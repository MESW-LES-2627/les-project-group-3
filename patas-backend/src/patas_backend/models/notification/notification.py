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


@dataclass
class Notification:
    """Something that happened to one of a person's requests, for them to see.

    It keeps no names: the text is built when it is read, so names stay current.
    """

    id: UUID
    recipient_id: UUID
    kind: NotificationKind
    application_id: UUID
    created_at: datetime
    read_at: datetime | None = None

    @classmethod
    def about(
        cls,
        kind: NotificationKind,
        *,
        recipient_id: UUID,
        application_id: UUID,
        at: datetime,
    ) -> "Notification":
        """A new notification, not read yet."""
        return cls(
            id=uuid4(),
            recipient_id=recipient_id,
            kind=kind,
            application_id=application_id,
            created_at=at,
        )

    @property
    def is_read(self) -> bool:
        return self.read_at is not None

    def mark_read(self, at: datetime) -> None:
        # Opening it twice keeps the first time.
        if not self.is_read:
            self.read_at = at
