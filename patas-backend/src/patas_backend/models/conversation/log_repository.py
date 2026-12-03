from typing import Any
from uuid import UUID

from sqlalchemy import Row, text
from sqlalchemy.ext.asyncio import AsyncSession

from patas_backend.models.conversation.log_entry import LogEntry

_COLUMNS = "id, application_id, author_id, entry_date, body, created_at, updated_at"
_INSERT = text(
    f"""
    INSERT INTO patas.log_entries ({_COLUMNS})
    VALUES (:id, :application_id, :author_id, :entry_date, :body,
        :created_at, :updated_at)
    """
)
_UPDATE = text(
    """
    UPDATE patas.log_entries
    SET entry_date = :entry_date, body = :body, updated_at = :updated_at
    WHERE id = :id
    """
)
_DELETE = text("DELETE FROM patas.log_entries WHERE id = :id")
_SELECT_ONE = text(f"SELECT {_COLUMNS} FROM patas.log_entries WHERE id = :id")
# created_at can tie, so id keeps the order the same on every read.
_SELECT_ALL = text(
    f"""
    SELECT {_COLUMNS} FROM patas.log_entries
    WHERE application_id = :application_id AND author_id = :author_id
    ORDER BY entry_date DESC, created_at DESC, id
    """
)


def _entry(row: Row[Any]) -> LogEntry:
    return LogEntry(
        id=row.id,
        application_id=row.application_id,
        author_id=row.author_id,
        entry_date=row.entry_date,
        body=row.body,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


class LogEntryRepository:
    """Persistence for LogEntry. The caller owns the transaction; never commits."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add(self, entry: LogEntry) -> None:
        await self._session.execute(
            _INSERT,
            {
                "id": entry.id,
                "application_id": entry.application_id,
                "author_id": entry.author_id,
                "entry_date": entry.entry_date,
                "body": entry.body,
                "created_at": entry.created_at,
                "updated_at": entry.updated_at,
            },
        )

    async def update(self, entry: LogEntry) -> None:
        """Save the revised date, body and time; the rest of an entry never changes."""
        await self._session.execute(
            _UPDATE,
            {
                "id": entry.id,
                "entry_date": entry.entry_date,
                "body": entry.body,
                "updated_at": entry.updated_at,
            },
        )

    async def delete(self, entry_id: UUID) -> None:
        await self._session.execute(_DELETE, {"id": entry_id})

    async def get(self, entry_id: UUID) -> LogEntry | None:
        result = await self._session.execute(_SELECT_ONE, {"id": entry_id})
        row = result.first()
        return _entry(row) if row is not None else None

    async def list_for(self, application_id: UUID, author_id: UUID) -> list[LogEntry]:
        """One person's entries on one request, latest date first."""
        result = await self._session.execute(
            _SELECT_ALL, {"application_id": application_id, "author_id": author_id}
        )
        return [_entry(row) for row in result]
