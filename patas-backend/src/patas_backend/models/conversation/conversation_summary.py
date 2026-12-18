from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from uuid import UUID

from patas_backend.models.adoption.status import ApplicationStatus
from patas_backend.models.conversation.attachment import MessageKind


class ConversationRole(StrEnum):
    """Which side of the request the caller is on."""

    OWNER = "owner"
    APPLICANT = "applicant"


@dataclass(frozen=True)
class LastMessage:
    """The newest message of a conversation: its kind, its text (None for a file)
    and when it was sent."""

    kind: MessageKind
    body: str | None
    sent_at: datetime


@dataclass(frozen=True)
class ConversationSummary:
    """One row of the caller's Messages page (US-43).

    A read model: it answers what the list shows and holds no rules. Only requests
    that were accepted at some point have a conversation, so accepted_at is set.
    """

    application_id: UUID
    animal_name: str
    animal_photo_url: str | None
    status: ApplicationStatus
    my_role: ConversationRole
    other_name: str
    other_username: str
    other_photo_url: str | None
    accepted_at: datetime
    last_message: LastMessage | None
