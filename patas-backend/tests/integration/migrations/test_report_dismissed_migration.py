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
    "VALUES (:reporter, 'Carla', 'carla@example.com', 'carla'), "
    "(:owner, 'Ana', 'ana@example.com', 'ana')",
    "INSERT INTO patas.animals (id, owner_id, name, species) "
    "VALUES (:animal, :owner, 'Rex', 'dog')",
)
_INSERT_REPORT = text(
    "INSERT INTO patas.reports (id, reporter_id, reason, reported_animal_id, status) "
    "VALUES (:id, :reporter, 'Inappropriate', :animal, "
    "CAST(:status AS patas.report_status))"
)


async def _seed(engine: AsyncEngine) -> dict[str, object]:
    ids = {"reporter": uuid4(), "owner": uuid4(), "animal": uuid4()}
    async with engine.begin() as conn:
        for statement in _SEED:
            await conn.execute(text(statement), ids)
    return ids


async def test_a_dismissed_report_is_not_active_so_the_reporter_can_report_again(
    scratch_database: tuple[Config, str],
) -> None:
    config, url = scratch_database
    await asyncio.to_thread(command.upgrade, config, "head")
    engine = create_async_engine(url)
    ids = await _seed(engine)

    async with engine.begin() as conn:
        await conn.execute(
            _INSERT_REPORT, {**ids, "id": uuid4(), "status": "dismissed"}
        )
        await conn.execute(_INSERT_REPORT, {**ids, "id": uuid4(), "status": "pending"})
    await engine.dispose()


async def test_downgrading_0021_turns_dismissed_into_resolved_and_keeps_the_rules(
    scratch_database: tuple[Config, str],
) -> None:
    config, url = scratch_database
    await asyncio.to_thread(command.upgrade, config, "head")
    engine = create_async_engine(url)
    ids = await _seed(engine)
    dismissed_id = uuid4()
    async with engine.begin() as conn:
        await conn.execute(
            _INSERT_REPORT, {**ids, "id": dismissed_id, "status": "dismissed"}
        )
    # Pooled connections cache the old type's id, which the downgrade rebuilds.
    await engine.dispose()

    await asyncio.to_thread(command.downgrade, config, "0020")
    engine = create_async_engine(url)

    async with engine.connect() as conn:
        status = await conn.scalar(
            text("SELECT status::text FROM patas.reports WHERE id = :id"),
            {"id": dismissed_id},
        )
        labels = await conn.scalar(
            text(
                "SELECT array_agg(enumlabel::text ORDER BY enumsortorder) "
                "FROM pg_enum WHERE enumtypid = 'patas.report_status'::regtype"
            )
        )
    assert status == "resolved"
    assert labels == ["pending", "under_review", "resolved"]

    # The one-active-report-per-target rule still holds after the type rebuild.
    async with engine.begin() as conn:
        await conn.execute(_INSERT_REPORT, {**ids, "id": uuid4(), "status": "pending"})
    with pytest.raises(IntegrityError):
        async with engine.begin() as conn:
            await conn.execute(
                _INSERT_REPORT, {**ids, "id": uuid4(), "status": "under_review"}
            )
    await engine.dispose()
