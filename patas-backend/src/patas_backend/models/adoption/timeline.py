from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from uuid import UUID, uuid4


class TimelineEntryKind(StrEnum):
    # US-26 (migration 0025). The database enum keeps this order.
    REQUEST_SENT = "request_sent"
    REQUEST_ACCEPTED = "request_accepted"
    REQUEST_DECLINED = "request_declined"
    REQUEST_WITHDRAWN = "request_withdrawn"
    HANDOVER_CONFIRMED = "handover_confirmed"
    REQUEST_ADOPTED = "request_adopted"
    REQUEST_CLOSED = "request_closed"


class TimelineActorRole(StrEnum):
    APPLICANT = "applicant"
    OWNER = "owner"
    SYSTEM = "system"
    ADMIN = "admin"


@dataclass(frozen=True)
class TimelineEntry:
    """One append-only event in the history of an adoption request (US-26)."""

    id: UUID
    application_id: UUID
    kind: TimelineEntryKind
    created_at: datetime
    actor_role: TimelineActorRole | None = None
    note: str | None = None

    @classmethod
    def record(
        cls,
        *,
        application_id: UUID,
        kind: TimelineEntryKind,
        at: datetime,
        actor_role: TimelineActorRole | None = None,
        note: str | None = None,
    ) -> "TimelineEntry":
        cleaned = note.strip() if note is not None else None
        return cls(
            id=uuid4(),
            application_id=application_id,
            kind=kind,
            created_at=at,
            actor_role=actor_role,
            note=cleaned or None,
        )
