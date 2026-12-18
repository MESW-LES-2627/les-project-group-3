from collections.abc import Awaitable
from datetime import datetime
from typing import Annotated, Literal
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, ConfigDict, model_validator

from patas_backend.auth.dependencies import get_current_user, require_platform_admin
from patas_backend.models.adoption import (
    AdoptionApplication,
    InvalidApplication,
    InvalidTransition,
)
from patas_backend.models.animal import Animal, InvalidAnimal
from patas_backend.models.report import (
    ActiveReportExists,
    InvalidReport,
    Report,
    UserReportCounts,
)
from patas_backend.models.user import CannotSuspendAdmin, User, UserAlreadySuspended
from patas_backend.services.file_store import FilesUnavailable
from patas_backend.services.rate_limit import limit_reports
from patas_backend.services.reports import ReportService

router = APIRouter()


class CreateReportBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str
    reported_animal_id: UUID | None = None
    reported_request_id: UUID | None = None
    reported_conversation_id: UUID | None = None

    @model_validator(mode="after")
    def exactly_one_target(self) -> "CreateReportBody":
        targets = (
            self.reported_animal_id,
            self.reported_request_id,
            self.reported_conversation_id,
        )
        if sum(target is not None for target in targets) != 1:
            raise ValueError("A report must identify exactly one target")
        return self


class ReportResponse(BaseModel):
    id: UUID
    reporter_id: UUID
    reason: str
    reported_animal_id: UUID | None
    reported_request_id: UUID | None
    reported_conversation_id: UUID | None
    status: str
    created_at: datetime

    @classmethod
    def from_report(cls, report: Report) -> "ReportResponse":
        if report.created_at is None:
            raise ValueError("A persisted report must have a creation time")
        return cls(
            id=report.id,
            reporter_id=report.reporter_id,
            reason=report.reason,
            reported_animal_id=report.reported_animal_id,
            reported_request_id=report.reported_request_id,
            reported_conversation_id=report.reported_conversation_id,
            status=report.status.value,
            created_at=report.created_at,
        )


class ActiveReportTargetResponse(BaseModel):
    type: Literal["animal", "request", "conversation"]
    id: UUID


class AdminReportUserResponse(BaseModel):
    id: UUID
    display_name: str
    username: str | None


AdminReportReporterResponse = AdminReportUserResponse


class AdminReportSummaryResponse(BaseModel):
    id: UUID
    reason: str
    created_at: datetime
    reporter: AdminReportUserResponse


class ListingReportSummaryResponse(AdminReportSummaryResponse):
    animal_id: UUID
    animal_name: str


class ListingReportDetailResponse(ListingReportSummaryResponse):
    reported_user: AdminReportUserResponse
    special_care_notes: str | None
    other_details: str | None
    photo_urls: list[str] | None


class RemoveListingBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str


class RequestRemovalResponse(BaseModel):
    application_id: UUID
    is_removed_by_admin: bool
    admin_removal_reason: str
    status: str

    @classmethod
    def from_application(
        cls, application: AdoptionApplication
    ) -> "RequestRemovalResponse":
        if application.admin_removal_reason is None:
            raise ValueError("A removed request must have a removal reason")
        return cls(
            application_id=application.id,
            is_removed_by_admin=application.is_removed_by_admin,
            admin_removal_reason=application.admin_removal_reason,
            status=application.status.value,
        )


class ListingRemovalResponse(BaseModel):
    animal_id: UUID
    is_removed_by_admin: bool
    admin_removal_reason: str

    @classmethod
    def from_animal(cls, animal: Animal) -> "ListingRemovalResponse":
        # The Animal guarantees a removed listing has a reason; Pydantic still
        # refuses a None one.
        return cls(
            animal_id=animal.id,
            is_removed_by_admin=animal.is_removed_by_admin,
            admin_removal_reason=animal.admin_removal_reason,  # type: ignore[arg-type]
        )


class RequestReportResponse(AdminReportSummaryResponse):
    reported_user: AdminReportUserResponse
    applicant_note: str
    owner_note: str | None
    animal_name: str
    application_status: str


class MessageReportSummaryResponse(AdminReportSummaryResponse):
    animal_name: str


class AdminMessageSenderResponse(BaseModel):
    id: UUID
    display_name: str
    username: str | None


class AdminMessageResponse(BaseModel):
    id: UUID
    kind: Literal["text", "photo", "document"]
    body: str | None
    sender: AdminMessageSenderResponse
    sent_at: datetime
    file_name: str | None
    file_size: int | None
    content_type: str | None
    attachment_url: str | None


class MessageReportDetailResponse(MessageReportSummaryResponse):
    reported_user: AdminReportUserResponse
    messages: list[AdminMessageResponse]


class UserReportCountsResponse(BaseModel):
    user_id: UUID
    total: int
    pending: int
    resolved: int
    dismissed: int

    @classmethod
    def from_counts(
        cls, user_id: UUID, counts: UserReportCounts
    ) -> "UserReportCountsResponse":
        return cls(
            user_id=user_id,
            total=counts.total,
            pending=counts.pending,
            resolved=counts.resolved,
            dismissed=counts.dismissed,
        )


class UserSuspensionResponse(BaseModel):
    user_id: UUID
    is_suspended: bool


def get_report_service(request: Request) -> ReportService:
    return ReportService(
        request.app.state.session_factory,
        request.app.state.dispatcher,
        request.app.state.file_store,
    )


@router.post(
    "/reports",
    response_model=ReportResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(limit_reports)],
)
async def submit_report(
    body: CreateReportBody,
    reporter: Annotated[User, Depends(get_current_user)],
    service: Annotated[ReportService, Depends(get_report_service)],
) -> ReportResponse:
    try:
        report = Report.file(
            reporter_id=reporter.id,
            reason=body.reason,
            reported_animal_id=body.reported_animal_id,
            reported_request_id=body.reported_request_id,
            reported_conversation_id=body.reported_conversation_id,
        )
        saved = await service.submit(report)
    except InvalidReport as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)
        ) from error
    except ActiveReportExists as error:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            {
                "code": "active_report_exists",
                "message": "An active report already exists.",
            },
        ) from error

    if saved is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Report target not found")
    return ReportResponse.from_report(saved)


@router.get("/me/reports/active", response_model=list[ActiveReportTargetResponse])
async def list_active_report_targets(
    reporter: Annotated[User, Depends(get_current_user)],
    service: Annotated[ReportService, Depends(get_report_service)],
) -> list[ActiveReportTargetResponse]:
    return [
        ActiveReportTargetResponse(type=target_type, id=target_id)
        for target_type, target_id in await service.active_targets(reporter.id)
    ]


@router.get(
    "/admin/reports/listings",
    response_model=list[ListingReportSummaryResponse],
    dependencies=[Depends(require_platform_admin)],
)
async def list_pending_listing_reports(
    service: Annotated[ReportService, Depends(get_report_service)],
) -> list[ListingReportSummaryResponse]:
    return [
        ListingReportSummaryResponse(**report)
        for report in await service.pending_listing_reports()
    ]


@router.get(
    "/admin/reports/listings/{report_id}",
    response_model=ListingReportDetailResponse,
    dependencies=[Depends(require_platform_admin)],
)
async def get_pending_listing_report(
    report_id: UUID,
    service: Annotated[ReportService, Depends(get_report_service)],
) -> ListingReportDetailResponse:
    report = await service.pending_listing_report(report_id)
    if report is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Pending listing report not found"
        )
    return ListingReportDetailResponse(**report)


@router.post(
    "/admin/reports/listings/{report_id}/remove",
    response_model=ListingRemovalResponse,
    dependencies=[Depends(require_platform_admin)],
)
async def remove_reported_listing(
    report_id: UUID,
    body: RemoveListingBody,
    service: Annotated[ReportService, Depends(get_report_service)],
) -> ListingRemovalResponse:
    try:
        animal = await service.remove_reported_listing(report_id, body.reason)
    except InvalidAnimal as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)
        ) from error
    if animal is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Pending listing report not found"
        )
    return ListingRemovalResponse.from_animal(animal)


@router.post(
    "/admin/reports/listings/{report_id}/dismiss",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_platform_admin)],
)
async def dismiss_listing_report(
    report_id: UUID,
    service: Annotated[ReportService, Depends(get_report_service)],
) -> None:
    if not await service.dismiss_listing_report(report_id):
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Pending listing report not found"
        )


@router.get(
    "/admin/reports/requests",
    response_model=list[RequestReportResponse],
    dependencies=[Depends(require_platform_admin)],
)
async def list_pending_request_reports(
    service: Annotated[ReportService, Depends(get_report_service)],
) -> list[RequestReportResponse]:
    return [
        RequestReportResponse(**report)
        for report in await service.pending_request_reports()
    ]


@router.get(
    "/admin/reports/requests/{report_id}",
    response_model=RequestReportResponse,
    dependencies=[Depends(require_platform_admin)],
)
async def get_pending_request_report(
    report_id: UUID,
    service: Annotated[ReportService, Depends(get_report_service)],
) -> RequestReportResponse:
    report = await service.pending_request_report(report_id)
    if report is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Pending request report not found"
        )
    return RequestReportResponse(**report)


async def _remove_request_response(
    action: Awaitable[AdoptionApplication | None],
    not_found_detail: str,
) -> RequestRemovalResponse:
    try:
        application = await action
    except (InvalidApplication, InvalidTransition) as error:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, str(error)
        ) from error
    if application is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, not_found_detail)
    return RequestRemovalResponse.from_application(application)


@router.post(
    "/admin/reports/requests/{report_id}/remove",
    response_model=RequestRemovalResponse,
    dependencies=[Depends(require_platform_admin)],
)
async def remove_reported_request(
    report_id: UUID,
    body: RemoveListingBody,
    service: Annotated[ReportService, Depends(get_report_service)],
) -> RequestRemovalResponse:
    return await _remove_request_response(
        service.remove_reported_request(report_id, body.reason),
        "Pending request report not found",
    )


@router.post(
    "/admin/reports/requests/{report_id}/dismiss",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_platform_admin)],
)
async def dismiss_request_report(
    report_id: UUID,
    service: Annotated[ReportService, Depends(get_report_service)],
) -> None:
    if not await service.dismiss_request_report(report_id):
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Pending request report not found"
        )


@router.get(
    "/admin/reports/messages",
    response_model=list[MessageReportSummaryResponse],
    dependencies=[Depends(require_platform_admin)],
)
async def list_pending_message_reports(
    service: Annotated[ReportService, Depends(get_report_service)],
) -> list[MessageReportSummaryResponse]:
    return [
        MessageReportSummaryResponse(**report)
        for report in await service.pending_message_reports()
    ]


@router.get(
    "/admin/reports/messages/{report_id}",
    response_model=MessageReportDetailResponse,
    dependencies=[Depends(require_platform_admin)],
)
async def get_pending_message_report(
    report_id: UUID,
    service: Annotated[ReportService, Depends(get_report_service)],
) -> MessageReportDetailResponse:
    report = await service.pending_message_report(report_id)
    if report is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Pending message report not found"
        )
    return MessageReportDetailResponse(**report)


@router.post(
    "/admin/reports/messages/{report_id}/remove",
    response_model=RequestRemovalResponse,
    dependencies=[Depends(require_platform_admin)],
)
async def remove_reported_message_request(
    report_id: UUID,
    body: RemoveListingBody,
    service: Annotated[ReportService, Depends(get_report_service)],
) -> RequestRemovalResponse:
    return await _remove_request_response(
        service.remove_reported_message_request(report_id, body.reason),
        "Pending message report not found",
    )


@router.post(
    "/admin/reports/messages/{report_id}/dismiss",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_platform_admin)],
)
async def dismiss_message_report(
    report_id: UUID,
    service: Annotated[ReportService, Depends(get_report_service)],
) -> None:
    if not await service.dismiss_message_report(report_id):
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Pending message report not found"
        )


@router.get(
    "/admin/reports/messages/{report_id}/files/{message_id}",
    dependencies=[Depends(require_platform_admin)],
)
async def open_admin_report_message_file(
    report_id: UUID,
    message_id: UUID,
    service: Annotated[ReportService, Depends(get_report_service)],
) -> Response:
    try:
        download = await service.open_message_attachment(report_id, message_id)
    except FilesUnavailable as error:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Files cannot be opened right now",
        ) from error
    if download is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found")
    return Response(
        content=download.data,
        media_type=download.content_type,
        headers={
            "Content-Disposition": _admin_inline(download.name),
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get(
    "/admin/users/{user_id}/report-counts",
    response_model=UserReportCountsResponse,
    dependencies=[Depends(require_platform_admin)],
)
async def get_user_report_counts(
    user_id: UUID,
    service: Annotated[ReportService, Depends(get_report_service)],
) -> UserReportCountsResponse:
    counts = await service.user_report_counts(user_id)
    if counts is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    return UserReportCountsResponse.from_counts(user_id, counts)


@router.post(
    "/admin/users/{user_id}/suspend",
    response_model=UserSuspensionResponse,
    dependencies=[Depends(require_platform_admin)],
)
async def suspend_user(
    user_id: UUID,
    service: Annotated[ReportService, Depends(get_report_service)],
) -> UserSuspensionResponse:
    try:
        user = await service.suspend_user(user_id)
    except (CannotSuspendAdmin, UserAlreadySuspended) as error:
        raise HTTPException(status.HTTP_409_CONFLICT, str(error)) from error
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    return UserSuspensionResponse(user_id=user.id, is_suspended=user.is_suspended)


def _admin_inline(name: str) -> str:
    plain = "".join(
        char if char.isascii() and char.isprintable() and char not in '"\\' else "_"
        for char in name
    )
    return f"inline; filename=\"{plain}\"; filename*=UTF-8''{quote(name, safe='')}"
