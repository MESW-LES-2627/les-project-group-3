"""admin request removal

Revision ID: 0023
Revises: 0022
"""

import sqlalchemy as sa

from alembic import op

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "adoption_applications",
        sa.Column(
            "is_removed_by_admin",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        schema="patas",
    )
    op.add_column(
        "adoption_applications",
        sa.Column("admin_removal_reason", sa.Text(), nullable=True),
        schema="patas",
    )
    op.create_check_constraint(
        "adoption_applications_admin_removal_reason_check",
        "adoption_applications",
        "(is_removed_by_admin AND admin_removal_reason IS NOT NULL "
        "AND char_length(btrim(admin_removal_reason)) > 0) "
        "OR (NOT is_removed_by_admin AND admin_removal_reason IS NULL)",
        schema="patas",
    )
    op.drop_constraint(
        "adoption_applications_accepted_at_status_check",
        "adoption_applications",
        schema="patas",
    )
    op.create_check_constraint(
        "adoption_applications_accepted_at_status_check",
        "adoption_applications",
        "status IN ('declined', 'withdrawn') "
        "OR (status = 'closed' AND is_removed_by_admin) "
        "OR (status IN ('accepted', 'adopted')) = (accepted_at IS NOT NULL)",
        schema="patas",
    )


def downgrade() -> None:
    op.drop_constraint(
        "adoption_applications_accepted_at_status_check",
        "adoption_applications",
        schema="patas",
    )
    op.create_check_constraint(
        "adoption_applications_accepted_at_status_check",
        "adoption_applications",
        "status IN ('declined', 'withdrawn') "
        "OR (status IN ('accepted', 'adopted')) = (accepted_at IS NOT NULL)",
        schema="patas",
    )
    op.drop_constraint(
        "adoption_applications_admin_removal_reason_check",
        "adoption_applications",
        schema="patas",
    )
    op.drop_column("adoption_applications", "admin_removal_reason", schema="patas")
    op.drop_column("adoption_applications", "is_removed_by_admin", schema="patas")
