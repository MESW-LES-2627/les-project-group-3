from datetime import date, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, ConfigDict

from patas_backend.auth.dependencies import get_current_user
from patas_backend.models.adoption import InvalidTransition
from patas_backend.models.conversation import InvalidLogEntry, LogEntry
from patas_backend.models.user import User
from patas_backend.services.conversation_log import LogService

router = APIRouter()

_NO_LOG = "Conversation not found"
_NO_ENTRY = "Log entry not found"


class LogEntryBody(BaseModel):
    # Types only. The rules (not blank, at most 2000 characters) live in the domain.
    # Any date is allowed: an entry may be a note about the past or a reminder.
    model_config = ConfigDict(extra="forbid")

    entry_date: date
    body: str


class LogEntryResponse(BaseModel):
    # No author or request: a log is only ever read by its author, on its request.
    id: UUID
    entry_date: date
    body: str
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_entry(cls, entry: LogEntry) -> "LogEntryResponse":
        return cls(
            id=entry.id,
            entry_date=entry.entry_date,
            body=entry.body,
            created_at=entry.created_at,
            updated_at=entry.updated_at,
        )


def get_log_service(request: Request) -> LogService:
    return LogService(request.app.state.session_factory)


def _closed(error: InvalidTransition) -> HTTPException:
    # The same answer as the chat's composer once the request ended.
    return HTTPException(
        status.HTTP_409_CONFLICT,
        {"code": "conversation_closed", "message": str(error)},
    )


def _invalid(error: InvalidLogEntry) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(error))


@router.get("/applications/{application_id}/log", response_model=list[LogEntryResponse])
async def read_log(
    application_id: UUID,
    actor: Annotated[User, Depends(get_current_user)],
    service: Annotated[LogService, Depends(get_log_service)],
) -> list[LogEntryResponse]:
    """The caller's own private log on a request, newest date first."""
    entries = await service.read(actor, application_id)
    if entries is None:
        # Also for someone who is neither side, and for a request never accepted.
        raise HTTPException(status.HTTP_404_NOT_FOUND, _NO_LOG)
    return [LogEntryResponse.from_entry(entry) for entry in entries]


@router.post(
    "/applications/{application_id}/log",
    response_model=LogEntryResponse,
    status_code=status.HTTP_201_CREATED,
)
async def write_log_entry(
    application_id: UUID,
    body: LogEntryBody,
    actor: Annotated[User, Depends(get_current_user)],
    service: Annotated[LogService, Depends(get_log_service)],
) -> LogEntryResponse:
    """A new entry in the caller's log, while the request is accepted."""
    try:
        entry = await service.write(actor, application_id, body.entry_date, body.body)
    except InvalidLogEntry as error:
        raise _invalid(error) from error
    except InvalidTransition as error:
        raise _closed(error) from error
    if entry is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, _NO_LOG)
    return LogEntryResponse.from_entry(entry)


@router.put(
    "/applications/{application_id}/log/{entry_id}",
    response_model=LogEntryResponse,
)
async def revise_log_entry(
    application_id: UUID,
    entry_id: UUID,
    body: LogEntryBody,
    actor: Annotated[User, Depends(get_current_user)],
    service: Annotated[LogService, Depends(get_log_service)],
) -> LogEntryResponse:
    """One of the caller's entries with a new date and text (the form sends both)."""
    try:
        entry = await service.revise(
            actor, application_id, entry_id, body.entry_date, body.body
        )
    except InvalidLogEntry as error:
        raise _invalid(error) from error
    except InvalidTransition as error:
        raise _closed(error) from error
    if entry is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, _NO_ENTRY)
    return LogEntryResponse.from_entry(entry)


@router.delete(
    "/applications/{application_id}/log/{entry_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def erase_log_entry(
    application_id: UUID,
    entry_id: UUID,
    actor: Annotated[User, Depends(get_current_user)],
    service: Annotated[LogService, Depends(get_log_service)],
) -> Response:
    """Delete one of the caller's entries, while the request is accepted."""
    try:
        erased = await service.erase(actor, application_id, entry_id)
    except InvalidTransition as error:
        raise _closed(error) from error
    if not erased:
        raise HTTPException(status.HTTP_404_NOT_FOUND, _NO_ENTRY)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
