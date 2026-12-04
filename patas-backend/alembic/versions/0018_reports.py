"""create reports

Revision ID: 0018
Revises: 0017
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None

report_status = postgresql.ENUM(
    "pending",
    "under_review",
    "resolved",
    name="report_status",
    schema="patas",
    create_type=False,
)


def upgrade() -> None:
    op.execute(
        "CREATE TYPE patas.report_status AS ENUM "
        "('pending', 'under_review', 'resolved')"
    )
    op.create_table(
        "reports",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("reporter_id", sa.Uuid(), nullable=False),
        sa.Column("reported_animal_id", sa.Uuid(), nullable=True),
        sa.Column("reported_request_id", sa.Uuid(), nullable=True),
        sa.Column("reported_conversation_id", sa.Uuid(), nullable=True),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column(
            "status",
            report_status,
            nullable=False,
            server_default="pending",
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(
            ["reporter_id"],
            ["patas.users.id"],
            name="reports_reporter_id_fkey",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["reported_animal_id"],
            ["patas.animals.id"],
            name="reports_reported_animal_id_fkey",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["reported_request_id"],
            ["patas.adoption_applications.id"],
            name="reports_reported_request_id_fkey",
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["reported_conversation_id"],
            ["patas.adoption_applications.id"],
            name="reports_reported_conversation_id_fkey",
            ondelete="RESTRICT",
        ),
        sa.CheckConstraint(
            "num_nonnulls("
            "reported_animal_id, reported_request_id, reported_conversation_id"
            ") = 1",
            name="reports_exactly_one_target_check",
        ),
        sa.CheckConstraint(
            "char_length(btrim(reason)) > 0",
            name="reports_reason_not_blank_check",
        ),
        schema="patas",
    )
    op.execute(
        """
        CREATE INDEX reports_reporter_created_at_idx
        ON patas.reports (reporter_id, created_at, id)
        """
    )
    op.execute(
        """
        CREATE INDEX reports_status_created_at_idx
        ON patas.reports (status, created_at, id)
        """
    )
    op.execute(
        """
        CREATE INDEX reports_reported_animal_idx
        ON patas.reports (reported_animal_id)
        """
    )
    for target in ("request", "conversation"):
        column = f"reported_{target}_id"
        op.execute(
            f"""
            CREATE INDEX reports_{column}_idx
            ON patas.reports ({column})
            """
        )
    for target in ("animal", "request", "conversation"):
        column = f"reported_{target}_id"
        op.execute(
            f"""
            CREATE UNIQUE INDEX reports_one_active_{target}_per_reporter_idx
            ON patas.reports (reporter_id, {column})
            WHERE status IN ('pending', 'under_review')
              AND {column} IS NOT NULL
            """
        )
    op.execute(
        """
        CREATE TRIGGER trigger_reports_set_updated_at
        BEFORE UPDATE ON patas.reports
        FOR EACH ROW EXECUTE FUNCTION patas.set_updated_at()
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER trigger_reports_set_updated_at ON patas.reports")
    op.drop_table("reports", schema="patas")
    op.execute("DROP TYPE patas.report_status")
