from dataclasses import dataclass
from uuid import UUID

from patas_backend.models.events import DomainEvent


@dataclass(frozen=True)
class ReportResolved(DomainEvent):
    """An administrator took moderation action that resolved a report (US-44)."""

    report_id: UUID
    reporter_id: UUID


@dataclass(frozen=True)
class ReportDismissed(DomainEvent):
    """An administrator dismissed a report as needing no action (US-44)."""

    report_id: UUID
    reporter_id: UUID
