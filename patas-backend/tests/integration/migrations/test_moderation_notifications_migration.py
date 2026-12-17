"""Migration 0027: moderation notification kinds and target FKs (US-44)."""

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
    "(:applicant, 'Bruno', 'bruno@example.com', 'bruno'), "
    "(:reporter, 'Carla', 'carla@example.com', 'carla')",
    "INSERT INTO patas.animals (id, owner_id, name, species) "
    "VALUES (:animal, :owner, 'Rex', 'dog')",
    "INSERT INTO patas.adoption_applications "
    "(id, animal_id, owner_id, applicant_id, applicant_note, applicant_profile) "
    "VALUES (:application, :animal, :owner, :applicant, 'Hello', '{}'::jsonb)",
    "INSERT INTO patas.reports (id, reporter_id, reason, reported_animal_id) "
    "VALUES (:report, :reporter, 'Misleading', :animal)",
)
_INSERT_NOTIFICATION = text(
    "INSERT INTO patas.notifications "
    "(id, recipient_id, kind, application_id, animal_id, report_id, created_at) "
    "VALUES (:id, :recipient_id, CAST(:kind AS patas.notification_kind), "
    ":application_id, :animal_id, :report_id, now())"
)
_KINDS = text(
    "SELECT array_agg(kind::text ORDER BY kind::text) FROM patas.notifications"
)
_LABELS = text(
    "SELECT array_agg(enumlabel::text ORDER BY enumsortorder) "
    "FROM pg_enum WHERE enumtypid = 'patas.notification_kind'::regtype"
)


async def _seed(engine: AsyncEngine) -> dict[str, object]:
    ids = {
        "owner": uuid4(),
        "applicant": uuid4(),
        "reporter": uuid4(),
        "animal": uuid4(),
        "application": uuid4(),
        "report": uuid4(),
    }
    async with engine.begin() as conn:
        for statement in _SEED:
            await conn.execute(text(statement), ids)
    return ids


async def test_moderation_notification_target_constraints_and_downgrade(
    scratch_database: tuple[Config, str],
) -> None:
    config, url = scratch_database
    await asyncio.to_thread(command.upgrade, config, "head")
    engine = create_async_engine(url)
    ids = await _seed(engine)

    # Valid rows for each moderation kind and an existing message_posted row
    async with engine.begin() as conn:
        await conn.execute(
            _INSERT_NOTIFICATION,
            {
                "id": uuid4(),
                "recipient_id": ids["owner"],
                "kind": "message_posted",
                "application_id": ids["application"],
                "animal_id": None,
                "report_id": None,
            },
        )
        await conn.execute(
            _INSERT_NOTIFICATION,
            {
                "id": uuid4(),
                "recipient_id": ids["owner"],
                "kind": "listing_removed",
                "application_id": None,
                "animal_id": ids["animal"],
                "report_id": None,
            },
        )
        await conn.execute(
            _INSERT_NOTIFICATION,
            {
                "id": uuid4(),
                "recipient_id": ids["applicant"],
                "kind": "request_removed",
                "application_id": ids["application"],
                "animal_id": None,
                "report_id": None,
            },
        )
        for kind in ("report_resolved", "report_dismissed"):
            await conn.execute(
                _INSERT_NOTIFICATION,
                {
                    "id": uuid4(),
                    "recipient_id": ids["reporter"],
                    "kind": kind,
                    "application_id": None,
                    "animal_id": None,
                    "report_id": ids["report"],
                },
            )

    # Check constraint rejects mismatched target FKs
    with pytest.raises(IntegrityError):
        async with engine.begin() as conn:
            await conn.execute(
                _INSERT_NOTIFICATION,
                {
                    "id": uuid4(),
                    "recipient_id": ids["owner"],
                    "kind": "listing_removed",
                    "application_id": ids["application"],
                    "animal_id": None,
                    "report_id": None,
                },
            )

    with pytest.raises(IntegrityError):
        async with engine.begin() as conn:
            await conn.execute(
                _INSERT_NOTIFICATION,
                {
                    "id": uuid4(),
                    "recipient_id": ids["reporter"],
                    "kind": "report_resolved",
                    "application_id": None,
                    "animal_id": ids["animal"],
                    "report_id": None,
                },
            )

    await engine.dispose()

    # Downgrade to 0026 removes moderation notifications, drops columns, rebuilds enum
    await asyncio.to_thread(command.downgrade, config, "0026")
    engine = create_async_engine(url)
    async with engine.connect() as conn:
        kinds = await conn.scalar(_KINDS)
        labels = await conn.scalar(_LABELS)
    assert kinds == ["message_posted"]
    assert labels == [
        "request_received",
        "request_accepted",
        "request_declined",
        "message_posted",
        "request_withdrawn",
        "request_closed",
        "request_adopted",
        "handover_confirmed",
    ]
    await engine.dispose()
