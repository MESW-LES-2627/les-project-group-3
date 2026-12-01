import asyncio
from uuid import UUID, uuid4

from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from alembic import command
from patas_backend.models.notification import NotificationKind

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
INSERT_NOTIFICATION = text(
    """
    INSERT INTO patas.notifications (id, recipient_id, kind, application_id, created_at)
    VALUES (:id, :recipient_id, 'request_received', :application_id, now())
    """
)
_COUNT = text("SELECT count(*) FROM patas.notifications")


async def _notified(engine: AsyncEngine) -> tuple[UUID, UUID]:
    """One notification, for someone with no animal or request of their own, so
    deleting them is not restricted. Returns the recipient and the request."""
    owner, applicant, recipient = uuid4(), uuid4(), uuid4()
    animal, application = uuid4(), uuid4()
    async with engine.begin() as conn:
        people = ((owner, "ana"), (applicant, "bruno"), (recipient, "carla"))
        for user_id, name in people:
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
        await conn.execute(
            INSERT_NOTIFICATION,
            {"id": uuid4(), "recipient_id": recipient, "application_id": application},
        )
    return recipient, application


async def test_the_kind_enum_matches_the_domain(engine: AsyncEngine) -> None:
    # A value on one side only would break at runtime on the repository's CAST.
    async with engine.connect() as conn:
        values = await conn.scalar(
            text("SELECT enum_range(NULL::patas.notification_kind)::text[]")
        )
    assert values == [kind.value for kind in NotificationKind]


async def test_deleting_the_recipient_deletes_their_notifications(
    engine: AsyncEngine,
) -> None:
    recipient, _ = await _notified(engine)

    async with engine.begin() as conn:
        await conn.execute(
            text("DELETE FROM patas.users WHERE id = :id"), {"id": recipient}
        )
        assert await conn.scalar(_COUNT) == 0


async def test_a_notification_is_only_a_pointer_to_its_request(
    engine: AsyncEngine,
) -> None:
    _, application = await _notified(engine)

    async with engine.begin() as conn:
        await conn.execute(
            text("DELETE FROM patas.adoption_applications WHERE id = :id"),
            {"id": application},
        )
        assert await conn.scalar(_COUNT) == 0


async def test_downgrading_0015_drops_the_table_and_its_kind(
    scratch_database: tuple[Config, str],
) -> None:
    config, url = scratch_database
    await asyncio.to_thread(command.upgrade, config, "head")
    engine = create_async_engine(url)
    async with engine.connect() as conn:
        # Without this, a missing 0015 would make the downgrade a silent no-op.
        at_head = await conn.scalar(text("SELECT to_regclass('patas.notifications')"))
    assert at_head is not None
    await asyncio.to_thread(command.downgrade, config, "0014")
    async with engine.connect() as conn:
        table = await conn.scalar(text("SELECT to_regclass('patas.notifications')"))
        kind = await conn.scalar(text("SELECT to_regtype('patas.notification_kind')"))
    await engine.dispose()
    assert table is None
    assert kind is None
