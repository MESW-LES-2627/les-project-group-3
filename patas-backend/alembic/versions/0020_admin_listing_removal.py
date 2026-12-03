"""admin listing removal

Revision ID: 0020
Revises: 0019
"""

import sqlalchemy as sa

from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "animals",
        sa.Column(
            "is_removed_by_admin",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        schema="patas",
    )
    op.add_column(
        "animals",
        sa.Column("admin_removal_reason", sa.Text(), nullable=True),
        schema="patas",
    )
    op.create_check_constraint(
        "animals_admin_removal_reason_check",
        "animals",
        "(is_removed_by_admin AND admin_removal_reason IS NOT NULL "
        "AND char_length(btrim(admin_removal_reason)) > 0) "
        "OR (NOT is_removed_by_admin AND admin_removal_reason IS NULL)",
        schema="patas",
    )


def downgrade() -> None:
    op.drop_constraint(
        "animals_admin_removal_reason_check", "animals", schema="patas"
    )
    op.drop_column("animals", "admin_removal_reason", schema="patas")
    op.drop_column("animals", "is_removed_by_admin", schema="patas")
