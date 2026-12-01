from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from patas_backend.models.notification.notification import NotificationKind


@dataclass(frozen=True)
class NotificationView:
    """A notification as the list shows it, with the animal and the other side.

    A read model: the names are joined when it is read, so they stay current. It
    holds no rules; a notification is marked read through Notification.mark_read.
    """

    id: UUID
    kind: NotificationKind
    application_id: UUID
    animal_name: str
    # The other side of the request from the one who reads it.
    other_name: str
    other_username: str
    created_at: datetime
    read_at: datetime | None


@dataclass(frozen=True)
class NotificationInbox:
    """The newest notifications of one person, and how many of all are unread."""

    notifications: list[NotificationView]
    unread_count: int
