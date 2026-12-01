"""add the adopter's district to the Matchmaker profile

Revision ID: 0016
Revises: 0015
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None

# The animals' district type from 0006, reused so both sides compare on one scale.
district = postgresql.ENUM(name="district", schema="patas", create_type=False)


def upgrade() -> None:
    # Optional, unlike the other answers: a profile saved before has none.
    op.add_column(
        "matchmaker_profiles",
        sa.Column("district", district, nullable=True),
        schema="patas",
    )


def downgrade() -> None:
    # Only the column: patas.district still belongs to the animals.
    op.drop_column("matchmaker_profiles", "district", schema="patas")
