import asyncio

from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from alembic import command

_TABLE = text("SELECT to_regclass('patas.log_entries')")
_INDEX = text("SELECT to_regclass('patas.log_entries_application_author_idx')")


async def test_upgrading_to_head_creates_the_table_and_its_index(
    scratch_database: tuple[Config, str],
) -> None:
    config, url = scratch_database
    await asyncio.to_thread(command.upgrade, config, "head")
    engine = create_async_engine(url)
    async with engine.connect() as conn:
        table = await conn.scalar(_TABLE)
        index = await conn.scalar(_INDEX)
    await engine.dispose()
    assert table is not None
    assert index is not None


async def test_downgrading_0018_drops_the_table_and_its_index(
    scratch_database: tuple[Config, str],
) -> None:
    config, url = scratch_database
    await asyncio.to_thread(command.upgrade, config, "head")
    engine = create_async_engine(url)
    async with engine.connect() as conn:
        # Without this, a missing 0018 would make the downgrade a silent no-op.
        assert await conn.scalar(_TABLE) is not None
    await asyncio.to_thread(command.downgrade, config, "0017")
    async with engine.connect() as conn:
        table = await conn.scalar(_TABLE)
        index = await conn.scalar(_INDEX)
    await engine.dispose()
    assert table is None
    assert index is None
