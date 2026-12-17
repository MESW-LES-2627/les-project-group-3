from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from uuid import UUID, uuid4


class NotificationKind(StrEnum):
    REQUEST_RECEIVED = "request_received"
    REQUEST_ACCEPTED = "request_accepted"
    REQUEST_DECLINED = "request_declined"
    MESSAGE_POSTED = "message_posted"
    # US-40 and US-41 (migration 0024). The database enum keeps this order.
    REQUEST_WITHDRAWN = "request_withdrawn"
    REQUEST_CLOSED = "request_closed"
    REQUEST_ADOPTED = "request_adopted"
    HANDOVER_CONFIRMED = "handover_confirmed"
    # US-44 (migration 0027). The database enum keeps this order.
    REPORT_RESOLVED = "report_resolved"
    REPORT_DISMISSED = "report_dismissed"
    LISTING_REMOVED = "listing_removed"
    REQUEST_REMOVED = "request_removed"


_REPORT_KINDS = frozenset(
    {NotificationKind.REPORT_RESOLVED, NotificationKind.REPORT_DISMISSED}
)


@dataclass
class Notification:
    """Something that happened to one of a person's requests, listings, or reports.

    It keeps no names: the text is built when it is read, so names stay current.
    """

    id: UUID
    recipient_id: UUID
    kind: NotificationKind
    created_at: datetime
    application_id: UUID | None = None
    animal_id: UUID | None = None
    report_id: UUID | None = None
    read_at: datetime | None = None

    def __post_init__(self) -> None:
        if self.kind is NotificationKind.LISTING_REMOVED:
            if (
                self.animal_id is None
                or self.application_id is not None
                or self.report_id is not None
            ):
                raise ValueError("listing_removed requires only animal_id")
        elif self.kind in _REPORT_KINDS:
            if (
                self.report_id is None
                or self.application_id is not None
                or self.animal_id is not None
            ):
                raise ValueError(f"{self.kind.value} requires only report_id")
        else:
            if (
                self.application_id is None
                or self.animal_id is not None
                or self.report_id is not None
            ):
                raise ValueError(f"{self.kind.value} requires only application_id")

    @classmethod
    def about(
        cls,
        kind: NotificationKind,
        *,
        recipient_id: UUID,
        at: datetime,
        application_id: UUID | None = None,
        animal_id: UUID | None = None,
        report_id: UUID | None = None,
    ) -> "Notification":
        """A new notification, not read yet."""
        return cls(
            id=uuid4(),
            recipient_id=recipient_id,
            kind=kind,
            application_id=application_id,
            animal_id=animal_id,
            report_id=report_id,
            created_at=at,
        )

    @property
    def is_read(self) -> bool:
        return self.read_at is not None

    def mark_read(self, at: datetime) -> None:
        # Opening it twice keeps the first time.
        if not self.is_read:
            self.read_at = at
