"""let a message be text or one file (photo or document)

Revision ID: 0015
Revises: 0014
"""

import sqlalchemy as sa

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None

_FILE_COLUMNS = (
    ("file_key", sa.Text()),
    ("file_name", sa.Text()),
    ("file_size", sa.Integer()),
    ("content_type", sa.Text()),
)


def upgrade() -> None:
    # Every message so far is text.
    op.add_column(
        "messages",
        sa.Column("kind", sa.Text(), nullable=False, server_default="text"),
        schema="patas",
    )
    for name, type_ in _FILE_COLUMNS:
        op.add_column("messages", sa.Column(name, type_), schema="patas")
    op.alter_column("messages", "body", nullable=True, schema="patas")
    op.drop_constraint("messages_body_check", "messages", schema="patas")
    # Like the domain: trimmed text of 1 to 2000 characters and no file, or one file
    # and no text. Anything else (an unknown kind, half a file) is refused.
    op.create_check_constraint(
        "messages_content_check",
        "messages",
        "(kind = 'text' AND body IS NOT NULL"
        " AND char_length(body) BETWEEN 1 AND 2000 AND body = btrim(body)"
        " AND file_key IS NULL AND file_name IS NULL"
        " AND file_size IS NULL AND content_type IS NULL)"
        " OR (kind IN ('photo', 'document') AND body IS NULL"
        " AND file_key IS NOT NULL AND file_name IS NOT NULL"
        " AND file_size > 0 AND content_type IS NOT NULL)",
        schema="patas",
    )


def downgrade() -> None:
    # 0014 had no files: their messages cannot go back, so they are dropped.
    op.execute("DELETE FROM patas.messages WHERE kind <> 'text'")
    op.drop_constraint("messages_content_check", "messages", schema="patas")
    op.create_check_constraint(
        "messages_body_check",
        "messages",
        "char_length(body) BETWEEN 1 AND 2000 AND body = btrim(body)",
        schema="patas",
    )
    op.alter_column("messages", "body", nullable=False, schema="patas")
    for name, _ in reversed(_FILE_COLUMNS):
        op.drop_column("messages", name, schema="patas")
    op.drop_column("messages", "kind", schema="patas")
