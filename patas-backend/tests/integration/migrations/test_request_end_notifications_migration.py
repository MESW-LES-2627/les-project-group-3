import asyncio
from uuid import uuid4

import pytest
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from alembic import command

_SEED = (
    "INSERT INTO patas.users (id, name, email, username) "
    "VALUES (:owner, 'Ana', 'ana@example.com', 'ana'), "
    "(:applicant, 'Bruno', 'bruno@example.com', 'bruno')",
    "INSERT INTO patas.animals (id, owner_id, name, species) "
    "VALUES (:animal, :owner, 'Rex', 'dog')",
    "INSERT INTO patas.adoption_applications "
    "(id, animal_id, owner_id, applicant_id, applicant_note, applicant_profile) "
    "VALUES (:application, :animal, :owner, :applicant, 'Hello', '{}'::jsonb)",
)
_INSERT_NOTIFICATION = text(
    "INSERT INTO patas.notifications "
    "(id, recipient_id, kind, application_id, created_at) "
    "VALUES (:id, :owner, CAST(:kind AS patas.notification_kind), :application, "
    "now())"
)
_KINDS = text(
    "SELECT array_agg(kind::text ORDER BY kind::text) FROM patas.notifications"
)
_LABELS = text(
    "SELECT array_agg(enumlabel::text ORDER BY enumsortorder) "
    "FROM pg_enum WHERE enumtypid = 'patas.notification_kind'::regtype"
)
_NEW_KINDS = (
    "request_withdrawn",
    "request_closed",
    "request_adopted",
    "handover_confirmed",
)


async def _seed(engine: AsyncEngine) -> dict[str, object]:
    ids = {
        "owner": uuid4(),
        "applicant": uuid4(),
        "animal": uuid4(),
        "application": uuid4(),
    }
    async with engine.begin() as conn:
        for statement in _SEED:
            await conn.execute(text(statement), ids)
    return ids


async def _notify(engine: AsyncEngine, ids: dict[str, object], kind: str) -> None:
    async with engine.begin() as conn:
        await conn.execute(_INSERT_NOTIFICATION, {**ids, "id": uuid4(), "kind": kind})


async def test_downgrading_0024_drops_the_new_kinds_and_keeps_the_rest(
    scratch_database: tuple[Config, str],
) -> None:
    config, url = scratch_database
    await asyncio.to_thread(command.upgrade, config, "head")
    engine = create_async_engine(url)
    ids = await _seed(engine)
    # Every new kind can be stored at head
    for kind in ("message_posted", *_NEW_KINDS):
        await _notify(engine, ids, kind)
    # Pooled connections cache the old type's id, which the downgrade rebuilds.
    await engine.dispose()

    await asyncio.to_thread(command.downgrade, config, "0023")
    engine = create_async_engine(url)

    async with engine.connect() as conn:
        kinds = await conn.scalar(_KINDS)
        labels = await conn.scalar(_LABELS)
    # The new kinds' notifications are gone, the older ones stay
    assert kinds == ["message_posted"]
    assert labels == [
        "request_received",
        "request_accepted",
        "request_declined",
        "message_posted",
    ]

    # One unread message notification per conversation still holds after the rebuild
    with pytest.raises(IntegrityError):
        await _notify(engine, ids, "message_posted")
    await engine.dispose()
