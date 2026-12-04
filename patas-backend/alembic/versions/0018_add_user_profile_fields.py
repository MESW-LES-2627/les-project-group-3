"""add user photo_url and bio profile fields

Revision ID: 0018
Revises: 0017
"""

import sqlalchemy as sa

from alembic import op

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users", sa.Column("photo_url", sa.Text(), nullable=True), schema="patas"
    )
    op.add_column("users", sa.Column("bio", sa.Text(), nullable=True), schema="patas")
    op.create_check_constraint(
        "users_photo_url_nonblank_check",
        "users",
        "photo_url IS NULL OR length(btrim(photo_url)) > 0",
        schema="patas",
    )
    op.create_check_constraint(
        "users_bio_length_check",
        "users",
        "bio IS NULL OR (length(btrim(bio)) > 0 AND char_length(bio) <= 500)",
        schema="patas",
    )


def downgrade() -> None:
    op.drop_constraint("users_bio_length_check", "users", schema="patas", type_="check")
    op.drop_constraint(
        "users_photo_url_nonblank_check", "users", schema="patas", type_="check"
    )
    op.drop_column("users", "bio", schema="patas")
    op.drop_column("users", "photo_url", schema="patas")
