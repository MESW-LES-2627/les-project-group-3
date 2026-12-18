from dataclasses import dataclass
from uuid import UUID

from patas_backend.models.events import DomainEvent


@dataclass(frozen=True)
class NotificationAdded(DomainEvent):
    """A notification was written for someone (US-39). A new message merged into an
    unread one carries that row's id, so it names a notification that exists.

    is_new is False for that merge: the person was already told (US-33 emails only
    new ones)."""

    notification_id: UUID
    recipient_id: UUID
    is_new: bool
