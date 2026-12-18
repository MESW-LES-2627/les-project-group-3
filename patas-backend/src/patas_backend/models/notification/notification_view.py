from dataclasses import dataclass
from datetime import datetime
from typing import Literal
from uuid import UUID

from patas_backend.models.notification.notification import NotificationKind

ReportTarget = Literal["listing", "request", "conversation"]


@dataclass(frozen=True)
class NotificationView:
    """A notification as the list shows it, with its target names joined at read time.

    A read model: names stay current, and moderation notifications never expose a
    reporter's identity (other_name and other_username stay None).
    """

    id: UUID
    kind: NotificationKind
    application_id: UUID | None
    animal_name: str | None
    # The other side of the request from the one who reads it; None for moderation.
    other_name: str | None
    other_username: str | None
    created_at: datetime
    read_at: datetime | None
    animal_id: UUID | None = None
    report_id: UUID | None = None
    report_target: ReportTarget | None = None


@dataclass(frozen=True)
class NotificationInbox:
    """The newest notifications of one person, and how many of all are unread."""

    notifications: list[NotificationView]
    unread_count: int
