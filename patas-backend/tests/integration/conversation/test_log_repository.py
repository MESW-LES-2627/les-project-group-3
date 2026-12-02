"""The log entries table through the repository and the real database."""

from datetime import UTC, date, datetime, timedelta
from uuid import UUID

import pytest
from adoption_factory import Factory, World, persist_application
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from patas_backend.models.adoption import AdoptionApplication, ApplicationStatus
from patas_backend.models.conversation import LogEntry, LogEntryRepository

NOW = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)


async def _accepted(factory: Factory, world: World) -> AdoptionApplication:
    return await persist_application(
        factory, world, applicant=world.bruno, status=ApplicationStatus.ACCEPTED
    )


def _entry(
    application_id: UUID, author_id: UUID, day: date, body: str, minutes: int = 0
) -> LogEntry:
    return LogEntry.write(
        application_id=application_id,
        author_id=author_id,
        entry_date=day,
        body=body,
        at=NOW + timedelta(minutes=minutes),
    )


async def test_add_then_list_only_authors_entries(
    session_factory: Factory, world: World
) -> None:
    request = await _accepted(session_factory, world)
    older = _entry(request.id, world.ana, date(2026, 11, 1), "Vet visit")
    tie_first = _entry(request.id, world.ana, date(2026, 12, 5), "Walk", minutes=1)
    tie_last = _entry(request.id, world.ana, date(2026, 12, 5), "Feed", minutes=2)
    bruno = _entry(request.id, world.bruno, date(2026, 12, 1), "Only for Bruno")

    async with session_factory.begin() as session:
        repository = LogEntryRepository(session)
        for entry in (older, tie_first, bruno, tie_last):
            await repository.add(entry)

    async with session_factory() as session:
        repository = LogEntryRepository(session)
        assert await repository.list_for(request.id, world.ana) == [
            tie_last,
            tie_first,
            older,
        ]
        assert await repository.list_for(request.id, world.bruno) == [bruno]
        assert await repository.get(older.id) == older
        assert await repository.get(bruno.id) == bruno


async def test_update_and_delete(session_factory: Factory, world: World) -> None:
    request = await _accepted(session_factory, world)
    entry = _entry(request.id, world.ana, date(2026, 12, 1), "First")
    other = _entry(request.id, world.ana, date(2026, 12, 2), "Other")
    async with session_factory.begin() as session:
        await LogEntryRepository(session).add(entry)
        await LogEntryRepository(session).add(other)

    revised = entry.revised(
        entry_date=date(2027, 1, 3), body="Second", at=NOW + timedelta(hours=1)
    )
    async with session_factory.begin() as session:
        await LogEntryRepository(session).update(revised)

    async with session_factory() as session:
        assert await LogEntryRepository(session).get(entry.id) == revised
        assert await LogEntryRepository(session).get(other.id) == other

    async with session_factory.begin() as session:
        await LogEntryRepository(session).delete(entry.id)

    async with session_factory() as session:
        assert await LogEntryRepository(session).get(entry.id) is None
        assert await LogEntryRepository(session).get(other.id) == other


@pytest.mark.parametrize("body", [" padded", "padded ", "", "x" * 2001])
async def test_db_rejects_untrimmed_body(
    session_factory: Factory, world: World, body: str
) -> None:
    request = await _accepted(session_factory, world)
    with pytest.raises(IntegrityError, match="log_entries_body_check"):
        async with session_factory.begin() as session:
            await session.execute(
                text(
                    """
                    INSERT INTO patas.log_entries (id, application_id, author_id,
                        entry_date, body, created_at, updated_at)
                    VALUES (gen_random_uuid(), :application_id, :author_id,
                        '2026-12-01', :body, now(), now())
                    """
                ),
                {"application_id": request.id, "author_id": world.ana, "body": body},
            )
