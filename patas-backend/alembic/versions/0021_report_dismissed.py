"""report dismissed status

An administrator can dismiss a listing report that needs no action (ADR 0038).
A dismissed report is no longer active, so the reporter may report again.

Revision ID: 0021
Revises: 0020
"""

from alembic import op

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None

_ACTIVE_INDEX_TARGETS = ("animal", "request", "conversation")


def upgrade() -> None:
    op.execute("ALTER TYPE patas.report_status ADD VALUE IF NOT EXISTS 'dismissed'")


def downgrade() -> None:
    # Postgres cannot drop an enum value, so the type is rebuilt without it. The
    # partial indexes compare status with the type, so they are rebuilt too.
    op.execute(
        "UPDATE patas.reports SET status = 'resolved' WHERE status = 'dismissed'"
    )
    for target in _ACTIVE_INDEX_TARGETS:
        op.execute(f"DROP INDEX patas.reports_one_active_{target}_per_reporter_idx")
    op.execute("ALTER TYPE patas.report_status RENAME TO report_status_old")
    op.execute(
        "CREATE TYPE patas.report_status AS ENUM "
        "('pending', 'under_review', 'resolved')"
    )
    op.execute("ALTER TABLE patas.reports ALTER COLUMN status DROP DEFAULT")
    op.execute(
        "ALTER TABLE patas.reports ALTER COLUMN status TYPE patas.report_status "
        "USING status::text::patas.report_status"
    )
    op.execute("ALTER TABLE patas.reports ALTER COLUMN status SET DEFAULT 'pending'")
    op.execute("DROP TYPE patas.report_status_old")
    for target in _ACTIVE_INDEX_TARGETS:
        column = f"reported_{target}_id"
        op.execute(
            f"""
            CREATE UNIQUE INDEX reports_one_active_{target}_per_reporter_idx
            ON patas.reports (reporter_id, {column})
            WHERE status IN ('pending', 'under_review')
              AND {column} IS NOT NULL
            """
        )
