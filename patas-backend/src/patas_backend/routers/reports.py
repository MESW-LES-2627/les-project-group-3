from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, model_validator

from patas_backend.auth.dependencies import get_current_user
from patas_backend.models.report import ActiveReportExists, InvalidReport, Report
from patas_backend.models.user import User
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


def get_report_service(request: Request) -> ReportService:
    return ReportService(request.app.state.session_factory)


@router.post(
    "/reports",
    response_model=ReportResponse,
    status_code=status.HTTP_201_CREATED,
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
