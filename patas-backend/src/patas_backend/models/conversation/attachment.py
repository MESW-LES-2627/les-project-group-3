from dataclasses import dataclass
from enum import StrEnum


class MessageKind(StrEnum):
    """What a message carries: text, or one file (US-22)."""

    TEXT = "text"
    PHOTO = "photo"
    DOCUMENT = "document"


@dataclass(frozen=True)
class Attachment:
    """The one file a message carries.

    `key` is where the file is kept in storage. It never leaves the server: the
    bucket is public, so whoever knew the key could open the file without asking
    Patas (ADR 0030).
    """

    kind: MessageKind
    key: str
    name: str
    size: int
    content_type: str

    def __post_init__(self) -> None:
        if self.kind is MessageKind.TEXT:
            raise ValueError("an attachment is a photo or a document")
