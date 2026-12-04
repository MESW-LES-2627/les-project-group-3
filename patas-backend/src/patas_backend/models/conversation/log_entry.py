from dataclasses import dataclass, replace
from datetime import date, datetime
from uuid import UUID, uuid4

from patas_backend.models.conversation.errors import InvalidLogEntry

MAX_LOG_ENTRY_LENGTH = 2000


def _cleaned(body: str) -> str:
    """The body trimmed; not blank, at most MAX_LOG_ENTRY_LENGTH long."""
    cleaned = body.strip()
    if not cleaned:
        raise InvalidLogEntry("a log entry must not be blank")
    if len(cleaned) > MAX_LOG_ENTRY_LENGTH:
        raise InvalidLogEntry(
            f"a log entry must have at most {MAX_LOG_ENTRY_LENGTH} characters"
        )
    return cleaned


@dataclass(frozen=True)
class LogEntry:
    """One dated note that one side keeps, privately, about an adoption request.

    Its own aggregate, like Message: the request never loads its entries. Unlike a
    message it can be revised and erased, but only by its author and only while the
    request is accepted; the request decides both (AdoptionApplication.write_log).
    The date is the day the note is about, so it may lie in the past or the future.
    """

    id: UUID
    application_id: UUID
    author_id: UUID
    entry_date: date
    body: str
    created_at: datetime
    updated_at: datetime

    @classmethod
    def write(
        cls,
        *,
        application_id: UUID,
        author_id: UUID,
        entry_date: date,
        body: str,
        at: datetime,
    ) -> "LogEntry":
        """A new entry: body trimmed, not blank, at most MAX_LOG_ENTRY_LENGTH."""
        return cls(
            id=uuid4(),
            application_id=application_id,
            author_id=author_id,
            entry_date=entry_date,
            body=_cleaned(body),
            created_at=at,
            updated_at=at,
        )

    def revised(self, *, entry_date: date, body: str, at: datetime) -> "LogEntry":
        """The same entry with a new date and body; id, author and creation stay."""
        return replace(self, entry_date=entry_date, body=_cleaned(body), updated_at=at)
