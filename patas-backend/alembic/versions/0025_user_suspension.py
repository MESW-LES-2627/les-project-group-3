"""user suspension

Revision ID: 0025
Revises: 0024
"""

import sqlalchemy as sa

from alembic import op

revision = "0025"
down_revision = "0024"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "is_suspended",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        schema="patas",
    )
    # Closing an accepted application when a participant is suspended keeps
    # accepted_at so the other participant can still read the conversation.
    op.drop_constraint(
        "adoption_applications_accepted_at_status_check",
        "adoption_applications",
        schema="patas",
    )
    op.create_check_constraint(
        "adoption_applications_accepted_at_status_check",
        "adoption_applications",
        "status IN ('declined', 'withdrawn', 'closed') "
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
        "OR (status = 'closed' AND is_removed_by_admin) "
        "OR (status IN ('accepted', 'adopted')) = (accepted_at IS NOT NULL)",
        schema="patas",
    )
    op.drop_column("users", "is_suspended", schema="patas")
