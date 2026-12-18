from datetime import datetime
from typing import Annotated
from urllib.parse import quote, unquote
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response, status
from pydantic import BaseModel, ConfigDict

from patas_backend.auth.dependencies import get_current_user
from patas_backend.models.adoption import ApplicationStatus, InvalidTransition
from patas_backend.models.adoption.errors import ApplicationUnauthorized
from patas_backend.models.conversation import (
    MAX_FILE_BYTES,
    ConversationRole,
    ConversationSummary,
    FilesClosed,
    InvalidFile,
    InvalidMessage,
    MessageKind,
    MessageView,
)
from patas_backend.models.conversation.quick_request import QuickRequestKind
from patas_backend.models.user import User
from patas_backend.services.conversation import ConversationService
from patas_backend.services.file_store import FilesUnavailable

router = APIRouter()


class MessageBody(BaseModel):
    # Types only. The rules (not blank, at most 2000 characters) live in the domain.
    # Unknown fields are a 422: who writes is the caller, never sent.
    model_config = ConfigDict(extra="forbid")

    body: str


class QuickRequestBody(BaseModel):
    # Unknown fields are a 422: who sends is the caller, never sent.
    model_config = ConfigDict(extra="forbid")

    kind: QuickRequestKind


class FileResponse(BaseModel):
    # Never the storage key: the bucket is public, so the key alone would open the
    # file without asking Patas (ADR 0030).
    name: str
    size: int
    content_type: str
    # Whether the file opens now (rule b): false once the request ended without an
    # adoption. The message stays in the conversation either way.
    available: bool


class MessageResponse(BaseModel):
    id: UUID
    application_id: UUID
    sender_id: UUID
    sender_name: str
    sender_username: str
    kind: MessageKind
    body: str | None
    file: FileResponse | None
    sent_at: datetime

    @classmethod
    def from_view(cls, view: MessageView, *, files_open: bool) -> "MessageResponse":
        file = None
        if (
            view.file_name is not None
            and view.file_size is not None
            and view.content_type is not None
        ):
            file = FileResponse(
                name=view.file_name,
                size=view.file_size,
                content_type=view.content_type,
                available=files_open,
            )
        return cls(
            id=view.id,
            application_id=view.application_id,
            sender_id=view.sender_id,
            sender_name=view.sender_name,
            sender_username=view.sender_username,
            kind=view.kind,
            body=view.body,
            file=file,
            sent_at=view.sent_at,
        )


class LastMessageResponse(BaseModel):
    kind: MessageKind
    # None for a photo or PDF: never the file's name or key (ADR 0030).
    body: str | None
    sent_at: datetime


class ConversationSummaryResponse(BaseModel):
    # One row of the caller's Messages page (US-43).
    application_id: UUID
    animal_name: str
    animal_photo_url: str | None
    status: ApplicationStatus
    my_role: ConversationRole
    other_name: str
    other_username: str
    other_photo_url: str | None
    accepted_at: datetime
    last_message: LastMessageResponse | None

    @classmethod
    def from_read_model(
        cls, summary: ConversationSummary
    ) -> "ConversationSummaryResponse":
        last = summary.last_message
        return cls(
            application_id=summary.application_id,
            animal_name=summary.animal_name,
            animal_photo_url=summary.animal_photo_url,
            status=summary.status,
            my_role=summary.my_role,
            other_name=summary.other_name,
            other_username=summary.other_username,
            other_photo_url=summary.other_photo_url,
            accepted_at=summary.accepted_at,
            last_message=None
            if last is None
            else LastMessageResponse(
                kind=last.kind, body=last.body, sent_at=last.sent_at
            ),
        )


def get_conversation_service(request: Request) -> ConversationService:
    return ConversationService(
        request.app.state.session_factory,
        request.app.state.dispatcher,
        request.app.state.file_store,
    )


@router.get("/me/conversations", response_model=list[ConversationSummaryResponse])
async def list_my_conversations(
    actor: Annotated[User, Depends(get_current_user)],
    service: Annotated[ConversationService, Depends(get_conversation_service)],
) -> list[ConversationSummaryResponse]:
    """The caller's conversations, most recent activity first. Never anyone else's."""
    summaries = await service.list_conversations(actor)
    return [ConversationSummaryResponse.from_read_model(s) for s in summaries]


@router.get(
    "/applications/{application_id}/messages", response_model=list[MessageResponse]
)
async def read_messages(
    application_id: UUID,
    actor: Annotated[User, Depends(get_current_user)],
    service: Annotated[ConversationService, Depends(get_conversation_service)],
    after: UUID | None = None,
) -> list[MessageResponse]:
    """The conversation of a request, oldest first; with `after`, the newer ones."""
    conversation = await service.read(actor, application_id, after)
    if conversation is None:
        # Also for someone who is neither side, and for a request never accepted.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    return [
        MessageResponse.from_view(message, files_open=conversation.files_open)
        for message in conversation.messages
    ]


@router.post(
    "/applications/{application_id}/messages",
    response_model=MessageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def post_message(
    application_id: UUID,
    body: MessageBody,
    actor: Annotated[User, Depends(get_current_user)],
    service: Annotated[ConversationService, Depends(get_conversation_service)],
) -> MessageResponse:
    """Owner or applicant writes in the conversation while the request is accepted."""
    try:
        view = await service.post(actor, application_id, body.body)
    except InvalidMessage as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)
        ) from error
    except InvalidTransition as error:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            {"code": "conversation_closed", "message": str(error)},
        ) from error
    if view is None:
        # Also for someone who is neither side: to them the request does not exist.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    # Sent only while the request is accepted, when files open.
    return MessageResponse.from_view(view, files_open=True)


@router.post(
    "/applications/{application_id}/quick-requests",
    response_model=MessageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def send_quick_request(
    application_id: UUID,
    body: QuickRequestBody,
    actor: Annotated[User, Depends(get_current_user)],
    service: Annotated[ConversationService, Depends(get_conversation_service)],
) -> MessageResponse:
    """Owner sends a one-tap prompt while the request is accepted (US-23)."""
    try:
        view = await service.send_quick_request(actor, application_id, body.kind)
    except ApplicationUnauthorized as error:
        raise HTTPException(status.HTTP_403_FORBIDDEN, str(error)) from error
    except InvalidTransition as error:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            {"code": "conversation_closed", "message": str(error)},
        ) from error
    if view is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    return MessageResponse.from_view(view, files_open=True)


@router.post(
    "/applications/{application_id}/files",
    response_model=MessageResponse,
    status_code=status.HTTP_201_CREATED,
)
async def send_file(
    application_id: UUID,
    request: Request,
    actor: Annotated[User, Depends(get_current_user)],
    service: Annotated[ConversationService, Depends(get_conversation_service)],
    # A header, not the address: a name like "Citizen card - Ana.pdf" is personal
    # and the address is written to access logs. Percent-encoded, since a header
    # carries ASCII only.
    file_name: Annotated[str, Header(alias="X-File-Name")] = "",
) -> MessageResponse:
    """Owner or applicant sends a photo or a PDF while the request is accepted. The
    body is the file itself; its type is read from its bytes, never from a header."""
    data = await _read_at_most(request, MAX_FILE_BYTES + 1)
    try:
        view = await service.share(
            actor, application_id, data, unquote(file_name, errors="replace")
        )
    except InvalidFile as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)
        ) from error
    except InvalidTransition as error:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            {"code": "conversation_closed", "message": str(error)},
        ) from error
    except FilesUnavailable as error:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "Files cannot be sent right now"
        ) from error
    if view is None:
        # Also for someone who is neither side: to them the request does not exist.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    # Sent only while the request is accepted, when files open.
    return MessageResponse.from_view(view, files_open=True)


async def _read_at_most(request: Request, limit: int) -> bytes:
    """The body, but no more than `limit` bytes: one byte over the maximum is
    enough to refuse the file, and a huge upload is never held in memory."""
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) >= limit:
            break
    return bytes(body[:limit])


@router.get("/applications/{application_id}/files/{message_id}")
async def open_file(
    application_id: UUID,
    message_id: UUID,
    actor: Annotated[User, Depends(get_current_user)],
    service: Annotated[ConversationService, Depends(get_conversation_service)],
) -> Response:
    """A photo or PDF of the conversation, for its two sides only. The bytes come
    through Patas: the key in storage never leaves the server (ADR 0030)."""
    try:
        download = await service.open_file(actor, application_id, message_id)
    except FilesClosed as error:
        raise HTTPException(
            status.HTTP_410_GONE, {"code": "files_closed", "message": str(error)}
        ) from error
    except FilesUnavailable as error:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "Files cannot be opened right now"
        ) from error
    if download is None:
        # Also for someone who is neither side: to them the file does not exist.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found")
    return Response(
        content=download.data,
        media_type=download.content_type,
        headers={
            "Content-Disposition": _inline(download.name),
            # Personal documents: no shared cache keeps a copy.
            "Cache-Control": "private, no-store",
            # The browser trusts our type and never guesses another one.
            "X-Content-Type-Options": "nosniff",
        },
    )


def _inline(name: str) -> str:
    """Shown in the browser, with the name in two forms (RFC 6266): a plain ASCII
    one for old browsers and the exact one encoded, so no quote, accent or line
    break in a name can change the header."""
    plain = "".join(
        c if c.isascii() and c.isprintable() and c not in '"\\' else "_" for c in name
    )
    return f"inline; filename=\"{plain}\"; filename*=UTF-8''{quote(name, safe='')}"
