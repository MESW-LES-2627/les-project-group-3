from typing import Literal
from uuid import UUID, uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine

INSERT_USER = text(
    "INSERT INTO patas.users (id, name, email, username) "
    "VALUES (:id, :name, :email, :name)"
)
INSERT_ANIMAL = text(
    "INSERT INTO patas.animals (id, owner_id, name, species) "
    "VALUES (:id, :owner_id, 'Rex', 'dog')"
)
INSERT_APPLICATION = text(
    """
    INSERT INTO patas.adoption_applications
        (id, animal_id, owner_id, applicant_id, applicant_note, applicant_profile)
    VALUES (:id, :animal_id, :owner_id, :applicant_id, 'Hello', CAST('{}' AS jsonb))
    """
)


async def _report_target_ids(engine: AsyncEngine) -> tuple[UUID, UUID, UUID]:
    reporter, owner, applicant, animal, application = (
        uuid4(),
        uuid4(),
        uuid4(),
        uuid4(),
        uuid4(),
    )
    async with engine.begin() as conn:
        for user_id, name in (
            (reporter, "Carla"),
            (owner, "Ana"),
            (applicant, "Bruno"),
        ):
            await conn.execute(
                INSERT_USER,
                {"id": user_id, "name": name, "email": f"{name}@example.com"},
            )
        await conn.execute(INSERT_ANIMAL, {"id": animal, "owner_id": owner})
        await conn.execute(
            INSERT_APPLICATION,
            {
                "id": application,
                "animal_id": animal,
                "owner_id": owner,
                "applicant_id": applicant,
            },
        )
    return reporter, animal, application


async def _insert_report(
    engine: AsyncEngine,
    reporter: UUID,
    target_column: Literal[
        "reported_animal_id", "reported_request_id", "reported_conversation_id"
    ],
    target_id: UUID,
) -> UUID:
    report_id = uuid4()
    async with engine.begin() as conn:
        await conn.execute(
            text(
                f"INSERT INTO patas.reports (id, reporter_id, reason, {target_column}) "
                "VALUES (:id, :reporter_id, 'Inappropriate', :target_id)"
            ),
            {"id": report_id, "reporter_id": reporter, "target_id": target_id},
        )
    return report_id


async def test_requests_and_conversations_are_separate_report_targets(
    engine: AsyncEngine,
) -> None:
    reporter, animal, application = await _report_target_ids(engine)
    await _insert_report(engine, reporter, "reported_animal_id", animal)
    await _insert_report(engine, reporter, "reported_request_id", application)
    conversation_report = await _insert_report(
        engine, reporter, "reported_conversation_id", application
    )

    with pytest.raises(IntegrityError, match="one_active_request_per_reporter"):
        await _insert_report(engine, reporter, "reported_request_id", application)

    async with engine.begin() as conn:
        await conn.execute(
            text("UPDATE patas.reports SET status = 'resolved' WHERE id = :id"),
            {"id": conversation_report},
        )
    await _insert_report(engine, reporter, "reported_conversation_id", application)

    async with engine.connect() as conn:
        targets = await conn.execute(
            text(
                """
                SELECT reported_request_id, reported_conversation_id
                FROM patas.reports ORDER BY created_at, id
                """
            )
        )
        columns = await conn.execute(
            text(
                """
                SELECT column_name FROM information_schema.columns
                WHERE table_schema = 'patas' AND table_name = 'reports'
                """
            )
        )
    report_columns = columns.scalars().all()
    assert sorted(targets.all(), key=str) == sorted(
        [
            (None, None),
            (application, None),
            (None, application),
            (None, application),
        ],
        key=str,
    )
    assert "reported_message_id" not in report_columns
    assert "reported_user_id" not in report_columns


async def test_a_report_requires_exactly_one_target(engine: AsyncEngine) -> None:
    reporter, animal, application = await _report_target_ids(engine)

    with pytest.raises(IntegrityError, match="reports_exactly_one_target_check"):
        async with engine.begin() as conn:
            await conn.execute(
                text(
                    """
                    INSERT INTO patas.reports (id, reporter_id, reason)
                    VALUES (:id, :reporter_id, 'Inappropriate')
                    """
                ),
                {"id": uuid4(), "reporter_id": reporter},
            )

    with pytest.raises(IntegrityError, match="reports_exactly_one_target_check"):
        async with engine.begin() as conn:
            await conn.execute(
                text(
                    """
                    INSERT INTO patas.reports
                        (id, reporter_id, reason, reported_animal_id,
                         reported_request_id)
                    VALUES (:id, :reporter_id, 'Inappropriate', :animal_id,
                            :application_id)
                    """
                ),
                {
                    "id": uuid4(),
                    "reporter_id": reporter,
                    "animal_id": animal,
                    "application_id": application,
                },
            )
