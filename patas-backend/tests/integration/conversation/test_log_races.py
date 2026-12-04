"""A log entry and a decline at the same time (US-38), through the services and the
real database. Same method as test_message_races: hold the animal's row lock, let
both contenders queue behind it in a known order, then release it."""

import asyncio
from datetime import date

import pytest
from adoption_factory import (
    NOW,
    Factory,
    World,
    adoption_dispatcher,
    load,
    owner_of,
    persist_application,
    until_blocked,
)
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from patas_backend.models.adoption import ApplicationStatus, InvalidTransition
from patas_backend.models.animal import AnimalRepository
from patas_backend.models.user import User
from patas_backend.services.adoption import AdoptionService
from patas_backend.services.conversation_log import LogService

S = ApplicationStatus
DAY = date(2026, 12, 2)


def _bruno(world: World) -> User:
    return User.provision(id=world.bruno, name="Bruno", email="bruno@example.com")


async def _stored_count(engine: AsyncEngine) -> int:
    async with engine.connect() as conn:
        return await conn.scalar(text("SELECT count(*) FROM patas.log_entries")) or 0


async def test_an_entry_queued_behind_a_decline_is_refused(
    engine: AsyncEngine, session_factory: Factory, world: World
) -> None:
    request = await persist_application(
        session_factory,
        world,
        applicant=world.bruno,
        status=S.ACCEPTED,
        accepted_at=NOW,
    )
    adoption = AdoptionService(session_factory, adoption_dispatcher())
    log = LogService(session_factory)

    async with session_factory.begin() as holder:
        await AnimalRepository(holder).get_for_update(world.rex)
        decline = asyncio.ensure_future(
            adoption.decline(owner_of(world), request.id, None)
        )
        await until_blocked(engine, 1)
        write = asyncio.ensure_future(
            log.write(_bruno(world), request.id, DAY, "Visit on Saturday")
        )
        await until_blocked(engine, 2)
    await asyncio.wait_for(decline, timeout=10)

    with pytest.raises(InvalidTransition):
        await asyncio.wait_for(write, timeout=10)
    assert (await load(session_factory, request.id)).status is S.DECLINED
    assert await _stored_count(engine) == 0


async def test_an_entry_ahead_of_a_decline_is_kept(
    engine: AsyncEngine, session_factory: Factory, world: World
) -> None:
    request = await persist_application(
        session_factory,
        world,
        applicant=world.bruno,
        status=S.ACCEPTED,
        accepted_at=NOW,
    )
    adoption = AdoptionService(session_factory, adoption_dispatcher())
    log = LogService(session_factory)

    async with session_factory.begin() as holder:
        await AnimalRepository(holder).get_for_update(world.rex)
        write = asyncio.ensure_future(
            log.write(_bruno(world), request.id, DAY, "Visit on Saturday")
        )
        await until_blocked(engine, 1)
        decline = asyncio.ensure_future(
            adoption.decline(owner_of(world), request.id, None)
        )
        await until_blocked(engine, 2)
    await asyncio.wait_for(asyncio.gather(write, decline), timeout=10)

    assert (await load(session_factory, request.id)).status is S.DECLINED
    assert await _stored_count(engine) == 1
