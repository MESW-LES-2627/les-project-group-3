from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from patas_backend.models.conversation.attachment import MessageKind


@dataclass(frozen=True)
class MessageView:
    """A message as the conversation shows it, with who wrote it.

    A read model: it answers what the page shows and holds no rules. Messages are
    written through AdoptionApplication.post_message, never through this.

    `file_key` is for the server only (opening the file); no response carries it.
    """

    id: UUID
    application_id: UUID
    sender_id: UUID
    sender_name: str
    sender_username: str
    kind: MessageKind
    body: str | None
    sent_at: datetime
    file_name: str | None
    file_size: int | None
    content_type: str | None
    file_key: str | None
