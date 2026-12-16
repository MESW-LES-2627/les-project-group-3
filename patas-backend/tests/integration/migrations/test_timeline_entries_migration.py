import asyncio
from datetime import UTC, datetime
from uuid import uuid4

from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from alembic import command
from patas_backend.models.adoption import TimelineEntryKind

_TABLE = text("SELECT to_regclass('patas.application_timeline_entries')")
_INDEX = text(
    "SELECT to_regclass('patas.application_timeline_entries_application_idx')"
)
_LABELS = text(
    "SELECT array_agg(enumlabel::text ORDER BY enumsortorder) "
    "FROM pg_enum WHERE enumtypid = 'patas.timeline_entry_kind'::regtype"
)


async def test_upgrading_0026_creates_table_and_backfills_existing_requests(
    scratch_database: tuple[Config, str],
) -> None:
    config, url = scratch_database
    await asyncio.to_thread(command.upgrade, config, "0025")
    engine = create_async_engine(url)

    owner = uuid4()
    applicant = uuid4()
    rex = uuid4()
    milo = uuid4()
    open_id = uuid4()
    accepted_id = uuid4()
    declined_id = uuid4()
    adopted_id = uuid4()
    withdrawn_after_confirm_id = uuid4()
    admin_closed_id = uuid4()

    t0 = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)
    t1 = datetime(2026, 12, 2, 10, 0, tzinfo=UTC)
    t2 = datetime(2026, 12, 3, 10, 0, tzinfo=UTC)
    t3 = datetime(2026, 12, 4, 10, 0, tzinfo=UTC)

    async with engine.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO patas.users (id, name, email, username) VALUES "
                "(:owner, 'Ana', 'ana@example.com', 'ana'), "
                "(:applicant, 'Bruno', 'bruno@example.com', 'bruno')"
            ),
            {"owner": owner, "applicant": applicant},
        )
        await conn.execute(
            text(
                "INSERT INTO patas.animals (id, owner_id, name, species) VALUES "
                "(:rex, :owner, 'Rex', 'dog'), (:milo, :owner, 'Milo', 'cat')"
            ),
            {"rex": rex, "milo": milo, "owner": owner},
        )
        insert_app = text(
            """
            INSERT INTO patas.adoption_applications
                (id, animal_id, owner_id, applicant_id, applicant_note,
                 applicant_profile, status, owner_note, accepted_at,
                 owner_confirmed_at, applicant_confirmed_at,
                 is_removed_by_admin, admin_removal_reason, created_at)
            VALUES (
                :id, :animal, :owner, :applicant, :note, '{}'::jsonb,
                CAST(:status AS patas.application_status), :owner_note,
                :accepted_at, :owner_confirmed_at, :applicant_confirmed_at,
                :removed, :removal_reason, :created_at
            )
            """
        )
        rows = [
            dict(
                id=open_id,
                animal=rex,
                status="open",
                note="Open note",
                owner_note=None,
                accepted_at=None,
                owner_confirmed_at=None,
                applicant_confirmed_at=None,
                removed=False,
                removal_reason=None,
                created_at=t0,
            ),
            dict(
                id=accepted_id,
                animal=milo,
                status="accepted",
                note="Accepted request note",
                owner_note="Welcome!",
                accepted_at=t1,
                owner_confirmed_at=None,
                applicant_confirmed_at=t2,
                removed=False,
                removal_reason=None,
                created_at=t0,
            ),
            dict(
                id=declined_id,
                animal=rex,
                status="declined",
                note="Declined request note",
                owner_note="Needs a garden",
                accepted_at=None,
                owner_confirmed_at=None,
                applicant_confirmed_at=None,
                removed=False,
                removal_reason=None,
                created_at=t0,
            ),
            dict(
                id=adopted_id,
                animal=rex,
                status="adopted",
                note="Adopted request note",
                owner_note="She is yours!",
                accepted_at=t1,
                owner_confirmed_at=t3,
                applicant_confirmed_at=t2,
                removed=False,
                removal_reason=None,
                created_at=t0,
            ),
            dict(
                id=withdrawn_after_confirm_id,
                animal=rex,
                status="withdrawn",
                note="Withdrawn request note",
                owner_note="Happy to meet you!",
                accepted_at=t1,
                owner_confirmed_at=t2,
                applicant_confirmed_at=None,
                removed=False,
                removal_reason=None,
                created_at=t0,
            ),
            dict(
                id=admin_closed_id,
                animal=rex,
                status="closed",
                note="Removed request note",
                owner_note=None,
                accepted_at=None,
                owner_confirmed_at=None,
                applicant_confirmed_at=None,
                removed=True,
                removal_reason="Violates guidelines",
                created_at=t0,
            ),
        ]
        for row in rows:
            await conn.execute(
                insert_app,
                {"owner": owner, "applicant": applicant, **row},
            )
    await engine.dispose()

    await asyncio.to_thread(command.upgrade, config, "head")
    engine = create_async_engine(url)
    async with engine.connect() as conn:
        assert await conn.scalar(_TABLE) is not None
        assert await conn.scalar(_INDEX) is not None
        assert await conn.scalar(_LABELS) == [k.value for k in TimelineEntryKind]

        result = await conn.execute(
            text(
                """
                SELECT application_id, kind::text, actor_role, note, created_at
                FROM patas.application_timeline_entries
                ORDER BY application_id, created_at ASC, id ASC
                """
            )
        )
        by_app: dict[object, list[tuple[str, str | None, str | None]]] = {}
        for app_id, kind, actor_role, note, _created_at in result:
            by_app.setdefault(app_id, []).append((kind, actor_role, note))

    await engine.dispose()

    assert by_app[open_id] == [("request_sent", "applicant", "Open note")]
    assert by_app[accepted_id] == [
        ("request_sent", "applicant", "Accepted request note"),
        ("request_accepted", "owner", "Welcome!"),
        ("handover_confirmed", "applicant", None),
    ]
    assert by_app[declined_id] == [
        ("request_sent", "applicant", "Declined request note"),
        ("request_declined", "owner", "Needs a garden"),
    ]
    assert by_app[adopted_id] == [
        ("request_sent", "applicant", "Adopted request note"),
        ("request_accepted", "owner", "She is yours!"),
        ("handover_confirmed", "applicant", None),
        ("request_adopted", "owner", None),
    ]
    assert by_app[withdrawn_after_confirm_id] == [
        ("request_sent", "applicant", "Withdrawn request note"),
        ("request_accepted", "owner", "Happy to meet you!"),
        ("handover_confirmed", "owner", None),
        ("request_withdrawn", "applicant", None),
    ]
    assert by_app[admin_closed_id] == [
        ("request_sent", "applicant", "Removed request note"),
        ("request_closed", "admin", "Violates guidelines"),
    ]


async def test_downgrading_0026_drops_the_table_index_and_enum(
    scratch_database: tuple[Config, str],
) -> None:
    config, url = scratch_database
    await asyncio.to_thread(command.upgrade, config, "head")
    engine = create_async_engine(url)
    async with engine.connect() as conn:
        assert await conn.scalar(_TABLE) is not None
    await engine.dispose()

    await asyncio.to_thread(command.downgrade, config, "0025")
    engine = create_async_engine(url)
    async with engine.connect() as conn:
        assert await conn.scalar(_TABLE) is None
        assert await conn.scalar(_INDEX) is None
        enum_exists = await conn.scalar(
            text("SELECT to_regtype('patas.timeline_entry_kind')")
        )
        assert enum_exists is None
    await engine.dispose()
