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
)
_INSERT_APP = text(
    "INSERT INTO patas.adoption_applications "
    "(id, animal_id, owner_id, applicant_id, applicant_note, "
    "applicant_profile, is_removed_by_admin, admin_removal_reason) "
    "VALUES (:id, :animal, :owner, :applicant, 'Note', '{}'::jsonb, "
    ":removed, :reason)"
)


async def _seed(engine: AsyncEngine) -> dict[str, object]:
    ids = {"owner": uuid4(), "applicant": uuid4(), "animal": uuid4()}
    async with engine.begin() as conn:
        for statement in _SEED:
            await conn.execute(text(statement), ids)
    return ids


async def test_admin_request_removal_enforces_reason_check_and_downgrades(
    scratch_database: tuple[Config, str],
) -> None:
    config, url = scratch_database
    await asyncio.to_thread(command.upgrade, config, "head")
    engine = create_async_engine(url)
    ids = await _seed(engine)

    async with engine.begin() as conn:
        await conn.execute(
            _INSERT_APP,
            {**ids, "id": uuid4(), "removed": True, "reason": "Abusive request"},
        )

    with pytest.raises(IntegrityError):
        async with engine.begin() as conn:
            await conn.execute(
                _INSERT_APP,
                {**ids, "id": uuid4(), "removed": True, "reason": "   "},
            )

    with pytest.raises(IntegrityError):
        async with engine.begin() as conn:
            await conn.execute(
                _INSERT_APP,
                {**ids, "id": uuid4(), "removed": False, "reason": "Unexpected"},
            )

    await engine.dispose()

    await asyncio.to_thread(command.downgrade, config, "0022")
    engine = create_async_engine(url)
    async with engine.connect() as conn:
        columns = await conn.scalars(
            text(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_schema = 'patas' "
                "AND table_name = 'adoption_applications'"
            )
        )
        col_set = set(columns)
    await engine.dispose()

    assert "is_removed_by_admin" not in col_set
    assert "admin_removal_reason" not in col_set
