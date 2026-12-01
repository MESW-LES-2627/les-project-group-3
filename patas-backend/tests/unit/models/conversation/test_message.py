from datetime import UTC, datetime
from uuid import uuid4

import pytest

from patas_backend.models.conversation import (
    MAX_MESSAGE_LENGTH,
    Attachment,
    InvalidMessage,
    Message,
    MessageKind,
)

NOW = datetime(2026, 11, 26, 10, 0, tzinfo=UTC)
APPLICATION, SENDER = uuid4(), uuid4()


def _write(body: str) -> Message:
    return Message.write(
        application_id=APPLICATION, sender_id=SENDER, body=body, at=NOW
    )


def test_a_message_keeps_who_wrote_it_where_and_when() -> None:
    message = _write("Hello")

    assert message.application_id == APPLICATION
    assert message.sender_id == SENDER
    assert message.sent_at == NOW
    assert message.body == "Hello"


def test_each_message_gets_its_own_id() -> None:
    assert _write("a").id != _write("a").id


def test_a_message_is_stored_trimmed() -> None:
    assert _write("  Can I visit Rex?\n").body == "Can I visit Rex?"


@pytest.mark.parametrize("body", ["", "   ", "\n\t "])
def test_a_blank_message_is_refused(body: str) -> None:
    with pytest.raises(InvalidMessage):
        _write(body)


def test_the_limit_is_2000_characters() -> None:
    assert MAX_MESSAGE_LENGTH == 2000
    assert len(_write("a" * 2000).body) == 2000


def test_a_message_of_2001_characters_is_refused() -> None:
    with pytest.raises(InvalidMessage):
        _write("a" * 2001)


def test_the_limit_counts_the_trimmed_message() -> None:
    assert len(_write("  " + "a" * 2000 + "  ").body) == 2000


# US-22: a message is text or one file, never both.

PHOTO = Attachment(
    kind=MessageKind.PHOTO,
    key="conversations/a/b.jpg",
    name="garden.jpg",
    size=1234,
    content_type="image/jpeg",
)


def test_a_written_message_is_text() -> None:
    message = _write("Hello")

    assert message.kind is MessageKind.TEXT
    assert message.attachment is None


def test_a_shared_file_is_a_message_without_text() -> None:
    message = Message.share(
        application_id=APPLICATION, sender_id=SENDER, attachment=PHOTO, at=NOW
    )

    assert message.kind is MessageKind.PHOTO
    assert message.body is None
    assert message.attachment == PHOTO
    assert message.application_id == APPLICATION
    assert message.sender_id == SENDER
    assert message.sent_at == NOW


def test_an_attachment_is_never_text() -> None:
    with pytest.raises(ValueError):
        Attachment(
            kind=MessageKind.TEXT,
            key="conversations/a/b.jpg",
            name="garden.jpg",
            size=1234,
            content_type="image/jpeg",
        )
