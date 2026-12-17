"""moderation outcome notifications (US-44)

Adds report_resolved, report_dismissed, listing_removed, and request_removed to
patas.notification_kind, makes application_id nullable, and adds nullable
animal_id and report_id target foreign keys enforced by a check constraint.

Revision ID: 0027
Revises: 0026
"""

import sqlalchemy as sa

from alembic import op

revision = "0027"
down_revision = "0026"
branch_labels = None
depends_on = None

_NEW_KINDS = (
    "report_resolved",
    "report_dismissed",
    "listing_removed",
    "request_removed",
)
_PREVIOUS_KINDS = (
    "request_received",
    "request_accepted",
    "request_declined",
    "message_posted",
    "request_withdrawn",
    "request_closed",
    "request_adopted",
    "handover_confirmed",
)


def upgrade() -> None:
    # Postgres requires new enum values to be committed before a check
    # constraint in the same migration references them.
    with op.get_context().autocommit_block():
        for kind in _NEW_KINDS:
            op.execute(
                f"ALTER TYPE patas.notification_kind ADD VALUE IF NOT EXISTS '{kind}'"
            )

    op.alter_column(
        "notifications",
        "application_id",
        existing_type=sa.Uuid(),
        nullable=True,
        schema="patas",
    )
    op.add_column(
        "notifications",
        sa.Column("animal_id", sa.Uuid(), nullable=True),
        schema="patas",
    )
    op.add_column(
        "notifications",
        sa.Column("report_id", sa.Uuid(), nullable=True),
        schema="patas",
    )
    op.create_foreign_key(
        "notifications_animal_id_fkey",
        "notifications",
        "animals",
        ["animal_id"],
        ["id"],
        source_schema="patas",
        referent_schema="patas",
        ondelete="CASCADE",
    )
    op.create_foreign_key(
        "notifications_report_id_fkey",
        "notifications",
        "reports",
        ["report_id"],
        ["id"],
        source_schema="patas",
        referent_schema="patas",
        ondelete="CASCADE",
    )
    op.create_check_constraint(
        "notifications_target_for_kind_check",
        "notifications",
        """
        (
            kind IN (
                'request_received', 'request_accepted', 'request_declined',
                'message_posted', 'request_withdrawn', 'request_closed',
                'request_adopted', 'handover_confirmed', 'request_removed'
            )
            AND application_id IS NOT NULL
            AND animal_id IS NULL
            AND report_id IS NULL
        )
        OR (
            kind = 'listing_removed'
            AND animal_id IS NOT NULL
            AND application_id IS NULL
            AND report_id IS NULL
        )
        OR (
            kind IN ('report_resolved', 'report_dismissed')
            AND report_id IS NOT NULL
            AND application_id IS NULL
            AND animal_id IS NULL
        )
        """,
        schema="patas",
    )


def downgrade() -> None:
    kinds = ", ".join(f"'{kind}'" for kind in _NEW_KINDS)
    op.execute(f"DELETE FROM patas.notifications WHERE kind IN ({kinds})")
    op.drop_constraint(
        "notifications_target_for_kind_check",
        "notifications",
        type_="check",
        schema="patas",
    )
    op.drop_constraint(
        "notifications_report_id_fkey",
        "notifications",
        type_="foreignkey",
        schema="patas",
    )
    op.drop_constraint(
        "notifications_animal_id_fkey",
        "notifications",
        type_="foreignkey",
        schema="patas",
    )
    op.drop_column("notifications", "report_id", schema="patas")
    op.drop_column("notifications", "animal_id", schema="patas")
    op.alter_column(
        "notifications",
        "application_id",
        existing_type=sa.Uuid(),
        nullable=False,
        schema="patas",
    )

    # Rebuild the enum without the 4 new values and restore the partial index.
    op.execute("DROP INDEX patas.notifications_unread_message_key")
    op.execute("ALTER TYPE patas.notification_kind RENAME TO notification_kind_old")
    previous = ", ".join(f"'{kind}'" for kind in _PREVIOUS_KINDS)
    op.execute(f"CREATE TYPE patas.notification_kind AS ENUM ({previous})")
    op.execute(
        "ALTER TABLE patas.notifications ALTER COLUMN kind "
        "TYPE patas.notification_kind USING kind::text::patas.notification_kind"
    )
    op.execute("DROP TYPE patas.notification_kind_old")
    op.execute(
        """
        CREATE UNIQUE INDEX notifications_unread_message_key
        ON patas.notifications (recipient_id, application_id)
        WHERE kind = 'message_posted' AND read_at IS NULL
        """
    )
