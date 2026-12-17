from typing import Any
from uuid import UUID

from sqlalchemy import Row, text
from sqlalchemy.ext.asyncio import AsyncSession

from patas_backend.models.adoption.timeline import (
    TimelineActorRole,
    TimelineEntry,
    TimelineEntryKind,
)

_INSERT = text(
    """
    INSERT INTO patas.application_timeline_entries
        (id, application_id, kind, actor_role, note, created_at)
    VALUES (
        :id,
        :application_id,
        CAST(:kind AS patas.timeline_entry_kind),
        :actor_role,
        :note,
        :created_at
    )
    """
)

_SELECT_BY_APPLICATION = text(
    """
    SELECT id, application_id, kind, actor_role, note, created_at
    FROM patas.application_timeline_entries
    WHERE application_id = :application_id
    ORDER BY created_at ASC, id ASC
    """
)


class TimelineRepository:
    """Append-only persistence for adoption request timeline entries (US-26)."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add(self, entry: TimelineEntry) -> None:
        await self._session.execute(
            _INSERT,
            {
                "id": entry.id,
                "application_id": entry.application_id,
                "kind": entry.kind.value,
                "actor_role": entry.actor_role.value if entry.actor_role else None,
                "note": entry.note,
                "created_at": entry.created_at,
            },
        )

    async def list_for_application(self, application_id: UUID) -> list[TimelineEntry]:
        result = await self._session.execute(
            _SELECT_BY_APPLICATION, {"application_id": application_id}
        )
        return [_to_domain(row) for row in result]


def _to_domain(row: Row[Any]) -> TimelineEntry:
    m = row._mapping
    return TimelineEntry(
        id=m["id"],
        application_id=m["application_id"],
        kind=TimelineEntryKind(m["kind"]),
        actor_role=(
            TimelineActorRole(m["actor_role"]) if m["actor_role"] is not None else None
        ),
        note=m["note"],
        created_at=m["created_at"],
    )
