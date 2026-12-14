"""notifications when a request ends or a handover is confirmed

US-40 and US-41 (ADR 0045): four new kinds, appended in the domain's order.

Revision ID: 0024
Revises: 0023
"""

from alembic import op

revision = "0024"
down_revision = "0023"
branch_labels = None
depends_on = None

_NEW_KINDS = (
    "request_withdrawn",
    "request_closed",
    "request_adopted",
    "handover_confirmed",
)


def upgrade() -> None:
    for kind in _NEW_KINDS:
        op.execute(
            f"ALTER TYPE patas.notification_kind ADD VALUE IF NOT EXISTS '{kind}'"
        )


def downgrade() -> None:
    # Postgres cannot drop an enum value, so the type is rebuilt without them, and
    # the notifications of the new kinds are deleted. The partial index compares the
    # kind with the type, so it is rebuilt too.
    kinds = ", ".join(f"'{kind}'" for kind in _NEW_KINDS)
    op.execute(f"DELETE FROM patas.notifications WHERE kind IN ({kinds})")
    op.execute("DROP INDEX patas.notifications_unread_message_key")
    op.execute("ALTER TYPE patas.notification_kind RENAME TO notification_kind_old")
    op.execute(
        "CREATE TYPE patas.notification_kind AS ENUM "
        "('request_received', 'request_accepted', 'request_declined', "
        "'message_posted')"
    )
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
