from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from uuid import UUID, uuid4


class InvalidReport(ValueError):
    """A report does not satisfy its domain invariants."""


class ActiveReportExists(Exception):
    """The reporter already has an active report for this target."""


class ReportStatus(StrEnum):
    PENDING = "pending"
    UNDER_REVIEW = "under_review"
    RESOLVED = "resolved"
    DISMISSED = "dismissed"


@dataclass(frozen=True, slots=True)
class UserReportCounts:
    """Moderation report counts against a user across all report categories."""

    total: int
    pending: int
    resolved: int
    dismissed: int


@dataclass(frozen=True, slots=True)
class Report:
    """A registered user's reason for reporting exactly one moderation target."""

    id: UUID
    reporter_id: UUID
    reason: str
    reported_animal_id: UUID | None = None
    reported_request_id: UUID | None = None
    reported_conversation_id: UUID | None = None
    status: ReportStatus = ReportStatus.PENDING
    created_at: datetime | None = None

    def __post_init__(self) -> None:
        targets = (
            self.reported_animal_id,
            self.reported_request_id,
            self.reported_conversation_id,
        )
        if sum(target is not None for target in targets) != 1:
            raise InvalidReport("a report must have exactly one target")
        reason = self.reason.strip()
        if not reason:
            raise InvalidReport("the reason must not be blank")
        object.__setattr__(self, "reason", reason)

    @classmethod
    def file(
        cls,
        *,
        reporter_id: UUID,
        reason: str,
        reported_animal_id: UUID | None = None,
        reported_request_id: UUID | None = None,
        reported_conversation_id: UUID | None = None,
    ) -> "Report":
        return cls(
            id=uuid4(),
            reporter_id=reporter_id,
            reason=reason,
            reported_animal_id=reported_animal_id,
            reported_request_id=reported_request_id,
            reported_conversation_id=reported_conversation_id,
        )
