from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict

from patas_backend.auth.dependencies import get_current_user
from patas_backend.models.adoption import (
    AdoptionApplication,
    AlreadyRequested,
    ApplicationStatus,
    HandoverItem,
    InvalidApplication,
    InvalidTransition,
    MatchmakerProfileRequired,
    OwnerCannotApply,
    ProfileSnapshot,
    ReceivedRequest,
    SentRequest,
    TimelineActorRole,
    TimelineEntry,
    TimelineEntryKind,
)
from patas_backend.models.animal import AnimalNotAvailable
from patas_backend.models.conversation import ConversationRole
from patas_backend.models.user import AccountSuspended, User
from patas_backend.services.adoption import AdoptionService

router = APIRouter()


class RequestToAdoptBody(BaseModel):
    # Types only. The note rules (not blank, at most 1000 characters) live in the
    # domain. Unknown fields are a 422: the owner and the profile are never sent.
    model_config = ConfigDict(extra="forbid")

    note: str


class OwnerReplyBody(BaseModel):
    # The owner's reply when accepting or declining. The note is optional, and its
    # length rule lives in the domain. Unknown fields are a 422: the status is
    # decided by the endpoint, never sent.
    model_config = ConfigDict(extra="forbid")

    note: str | None = None


class HandoverItemBody(BaseModel):
    # Only whether the item is ticked. The item is in the path, and who is ticking
    # is the caller. Unknown fields are a 422.
    model_config = ConfigDict(extra="forbid")

    checked: bool


class HandoverChecklistResponse(BaseModel):
    # The ticked items after the change, in a stable order.
    checked: list[HandoverItem]


class ApplicationResponse(BaseModel):
    # What the applicant sent, and the owner's reply once there is one. The copy of
    # the applicant's profile is for the owner and is not part of this response.
    id: UUID
    animal_id: UUID
    status: ApplicationStatus
    note: str
    owner_note: str | None
    owner_confirmed_at: datetime | None
    applicant_confirmed_at: datetime | None
    is_removed_by_admin: bool = False
    admin_removal_reason: str | None = None
    created_at: datetime | None

    @classmethod
    def from_domain(cls, application: AdoptionApplication) -> "ApplicationResponse":
        return cls(
            id=application.id,
            animal_id=application.animal_id,
            status=application.status,
            note=application.applicant_note,
            owner_note=application.owner_note,
            owner_confirmed_at=application.owner_confirmed_at,
            applicant_confirmed_at=application.applicant_confirmed_at,
            is_removed_by_admin=application.is_removed_by_admin,
            admin_removal_reason=application.admin_removal_reason,
            created_at=application.created_at,
        )


class SentRequestResponse(BaseModel):
    # One row of the applicant's list. The owner's reply is shown; the copy of the
    # applicant's own profile is not.
    id: UUID
    animal_id: UUID
    animal_name: str
    animal_photo_url: str | None
    status: ApplicationStatus
    note: str
    owner_note: str | None
    owner_confirmed_at: datetime | None
    applicant_confirmed_at: datetime | None
    handover_checked: list[HandoverItem]
    # Set once the request was accepted: from then on it has a conversation.
    accepted_at: datetime | None
    is_removed_by_admin: bool = False
    admin_removal_reason: str | None = None
    created_at: datetime

    @classmethod
    def from_read_model(cls, request: SentRequest) -> "SentRequestResponse":
        return cls(
            id=request.id,
            animal_id=request.animal_id,
            animal_name=request.animal_name,
            animal_photo_url=request.animal_photo_url,
            status=request.status,
            note=request.applicant_note,
            owner_note=request.owner_note,
            owner_confirmed_at=request.owner_confirmed_at,
            applicant_confirmed_at=request.applicant_confirmed_at,
            handover_checked=sorted(request.handover_checked),
            accepted_at=request.accepted_at,
            is_removed_by_admin=request.is_removed_by_admin,
            admin_removal_reason=request.admin_removal_reason,
            created_at=request.created_at,
        )


class MatchmakerProfileResponse(BaseModel):
    housing: str
    activity: str
    time_away: str
    experience: str
    has_children: bool
    has_dogs: bool
    has_cats: bool

    @classmethod
    def from_snapshot(cls, profile: ProfileSnapshot) -> "MatchmakerProfileResponse":
        return cls(**profile.to_json())


class ReceivedRequestResponse(BaseModel):
    id: UUID
    animal_id: UUID
    animal_name: str
    animal_photo_url: str | None
    applicant_name: str
    applicant_username: str
    applicant_photo_url: str | None
    applicant_bio: str | None
    status: ApplicationStatus
    note: str
    owner_note: str | None
    applicant_profile: MatchmakerProfileResponse
    compatibility_concerns: list[str]
    owner_confirmed_at: datetime | None
    applicant_confirmed_at: datetime | None
    handover_checked: list[HandoverItem]
    # Set once the request was accepted: from then on it has a conversation.
    accepted_at: datetime | None
    is_removed_by_admin: bool = False
    admin_removal_reason: str | None = None
    created_at: datetime

    @classmethod
    def from_read_model(cls, request: ReceivedRequest) -> "ReceivedRequestResponse":
        return cls(
            id=request.id,
            animal_id=request.animal_id,
            animal_name=request.animal_name,
            animal_photo_url=request.animal_photo_url,
            applicant_name=request.applicant_name,
            applicant_username=request.applicant_username,
            applicant_photo_url=request.applicant_photo_url,
            applicant_bio=request.applicant_bio,
            status=request.status,
            note=request.applicant_note,
            owner_note=request.owner_note,
            applicant_profile=MatchmakerProfileResponse.from_snapshot(
                request.applicant_profile
            ),
            compatibility_concerns=list(request.compatibility_concerns),
            owner_confirmed_at=request.owner_confirmed_at,
            applicant_confirmed_at=request.applicant_confirmed_at,
            handover_checked=sorted(request.handover_checked),
            accepted_at=request.accepted_at,
            is_removed_by_admin=request.is_removed_by_admin,
            admin_removal_reason=request.admin_removal_reason,
            created_at=request.created_at,
        )


class MyRequestResponse(BaseModel):
    # The request a page is about, and which side the caller is on (US-43).
    role: ConversationRole
    request: SentRequestResponse | ReceivedRequestResponse


class TimelineEntryResponse(BaseModel):
    # One chronological step in a request's history (US-26).
    id: UUID
    kind: TimelineEntryKind
    actor_role: TimelineActorRole | None
    note: str | None
    created_at: datetime

    @classmethod
    def from_domain(cls, entry: TimelineEntry) -> "TimelineEntryResponse":
        return cls(
            id=entry.id,
            kind=entry.kind,
            actor_role=entry.actor_role,
            note=entry.note,
            created_at=entry.created_at,
        )


def get_adoption_service(request: Request) -> AdoptionService:
    return AdoptionService(
        request.app.state.session_factory, request.app.state.dispatcher
    )


def _conflict(code: str, error: Exception) -> HTTPException:
    # One 409 with several causes: the code lets the page tell them apart.
    return HTTPException(
        status.HTTP_409_CONFLICT, {"code": code, "message": str(error)}
    )


@router.post(
    "/animals/{animal_id}/applications",
    response_model=ApplicationResponse,
    status_code=status.HTTP_201_CREATED,
)
async def request_to_adopt(
    animal_id: UUID,
    body: RequestToAdoptBody,
    applicant: Annotated[User, Depends(get_current_user)],
    service: Annotated[AdoptionService, Depends(get_adoption_service)],
) -> ApplicationResponse:
    try:
        application = await service.request_to_adopt(applicant, animal_id, body.note)
    # OwnerCannotApply is an InvalidApplication, so it has to be caught first.
    except (AccountSuspended, OwnerCannotApply) as error:
        raise HTTPException(status.HTTP_403_FORBIDDEN, str(error)) from error
    except InvalidApplication as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)
        ) from error
    except AnimalNotAvailable as error:
        raise _conflict("animal_not_available", error) from error
    except AlreadyRequested as error:
        raise _conflict("already_requested", error) from error
    except MatchmakerProfileRequired as error:
        raise _conflict("matchmaker_profile_required", error) from error

    if application is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Animal not found")
    return ApplicationResponse.from_domain(application)


@router.get("/animals/{animal_id}/my-application", response_model=ApplicationResponse)
async def get_my_application(
    animal_id: UUID,
    applicant: Annotated[User, Depends(get_current_user)],
    service: Annotated[AdoptionService, Depends(get_adoption_service)],
) -> ApplicationResponse:
    """The caller's open or accepted request for this animal: 404 if there is none."""
    application = await service.get_active_request(applicant, animal_id)
    if application is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No active request")
    return ApplicationResponse.from_domain(application)


@router.get("/me/applications", response_model=list[SentRequestResponse])
async def list_my_applications(
    applicant: Annotated[User, Depends(get_current_user)],
    service: Annotated[AdoptionService, Depends(get_adoption_service)],
) -> list[SentRequestResponse]:
    """Every request the caller sent, newest first. Never anyone else's."""
    requests = await service.list_my_requests(applicant)
    return [SentRequestResponse.from_read_model(request) for request in requests]


@router.get("/me/received-applications", response_model=list[ReceivedRequestResponse])
async def list_received_applications(
    owner: Annotated[User, Depends(get_current_user)],
    service: Annotated[AdoptionService, Depends(get_adoption_service)],
) -> list[ReceivedRequestResponse]:
    """Every request for the caller's animals, newest first."""
    requests = await service.list_received_requests(owner)
    return [ReceivedRequestResponse.from_read_model(request) for request in requests]


@router.get("/applications/{application_id}", response_model=MyRequestResponse)
async def read_application(
    application_id: UUID,
    actor: Annotated[User, Depends(get_current_user)],
    service: Annotated[AdoptionService, Depends(get_adoption_service)],
) -> MyRequestResponse:
    """One request seen from the caller's side. 404 to anyone else."""
    request = await service.get_request(actor, application_id)
    if request is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    if isinstance(request, ReceivedRequest):
        return MyRequestResponse(
            role=ConversationRole.OWNER,
            request=ReceivedRequestResponse.from_read_model(request),
        )
    return MyRequestResponse(
        role=ConversationRole.APPLICANT,
        request=SentRequestResponse.from_read_model(request),
    )


@router.get(
    "/applications/{application_id}/timeline",
    response_model=list[TimelineEntryResponse],
)
async def list_application_timeline(
    application_id: UUID,
    actor: Annotated[User, Depends(get_current_user)],
    service: Annotated[AdoptionService, Depends(get_adoption_service)],
) -> list[TimelineEntryResponse]:
    """US-26: chronological timeline of one request. 404 to anyone else."""
    entries = await service.get_timeline(actor, application_id)
    if entries is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    return [TimelineEntryResponse.from_domain(entry) for entry in entries]


@router.post(
    "/applications/{application_id}/accept", response_model=ApplicationResponse
)
async def accept_application(
    application_id: UUID,
    owner: Annotated[User, Depends(get_current_user)],
    service: Annotated[AdoptionService, Depends(get_adoption_service)],
    body: OwnerReplyBody | None = None,
) -> ApplicationResponse:
    try:
        application = await service.accept(
            owner, application_id, body.note if body else None
        )
    except InvalidApplication as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)
        ) from error
    # AnimalNotAvailable is an invalid transition of the animal, not of the request.
    except AnimalNotAvailable as error:
        raise _conflict("animal_not_available", error) from error
    except InvalidTransition as error:
        raise _conflict("invalid_transition", error) from error
    if application is None:
        # Also for someone else's animal: to them the request does not exist.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    return ApplicationResponse.from_domain(application)


@router.post(
    "/applications/{application_id}/decline", response_model=ApplicationResponse
)
async def decline_application(
    application_id: UUID,
    owner: Annotated[User, Depends(get_current_user)],
    service: Annotated[AdoptionService, Depends(get_adoption_service)],
    body: OwnerReplyBody | None = None,
) -> ApplicationResponse:
    try:
        application = await service.decline(
            owner, application_id, body.note if body else None
        )
    except InvalidApplication as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)
        ) from error
    except InvalidTransition as error:
        raise _conflict("invalid_transition", error) from error
    if application is None:
        # Also for someone else's animal: to them the request does not exist.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    return ApplicationResponse.from_domain(application)


@router.post(
    "/applications/{application_id}/withdraw", response_model=ApplicationResponse
)
async def withdraw_application(
    application_id: UUID,
    applicant: Annotated[User, Depends(get_current_user)],
    service: Annotated[AdoptionService, Depends(get_adoption_service)],
) -> ApplicationResponse:
    try:
        application = await service.withdraw(applicant, application_id)
    except InvalidTransition as error:
        raise _conflict("invalid_transition", error) from error
    if application is None:
        # Also for someone else's request: to them it does not exist.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    return ApplicationResponse.from_domain(application)


@router.post(
    "/applications/{application_id}/confirm-handover",
    response_model=ApplicationResponse,
)
async def confirm_handover(
    application_id: UUID,
    actor: Annotated[User, Depends(get_current_user)],
    service: Annotated[AdoptionService, Depends(get_adoption_service)],
) -> ApplicationResponse:
    """Owner or applicant confirms the handover; the second confirmation adopts."""
    try:
        application = await service.confirm_handover(actor, application_id)
    except InvalidTransition as error:
        raise _conflict("invalid_transition", error) from error
    if application is None:
        # Also for someone who is neither side: to them it does not exist.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    return ApplicationResponse.from_domain(application)


@router.put(
    "/applications/{application_id}/handover/{item}",
    response_model=HandoverChecklistResponse,
)
async def set_handover_item(
    application_id: UUID,
    item: HandoverItem,
    body: HandoverItemBody,
    actor: Annotated[User, Depends(get_current_user)],
    service: Annotated[AdoptionService, Depends(get_adoption_service)],
) -> HandoverChecklistResponse:
    """Owner or applicant ticks or unticks one handover checklist item."""
    try:
        application = await service.set_handover_item(
            actor, application_id, item, body.checked
        )
    except InvalidTransition as error:
        raise _conflict("invalid_transition", error) from error
    if application is None:
        # Also for someone who is neither side: to them it does not exist.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    return HandoverChecklistResponse(checked=sorted(application.handover_checked))
