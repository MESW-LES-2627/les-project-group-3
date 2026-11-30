"""US-22: a message is text or one file. What the database keeps, what the API shows,
and what is announced live. Ana owns Rex and Bruno's request was accepted."""

from datetime import UTC, datetime
from uuid import UUID

import httpx
import pytest
from adoption_endpoint import ANA, BRUNO, S, _bearer, _request, _save, _seed_rex
from live import RecordingPublisher
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker
from token_issuer import TokenIssuer

from patas_backend.models.conversation import (
    Attachment,
    Message,
    MessageKind,
    MessageRepository,
)

NOW = datetime(2026, 11, 30, 10, 0, tzinfo=UTC)
KEY = "conversations/secret/9f1c.jpg"
PHOTO = Attachment(
    kind=MessageKind.PHOTO,
    key=KEY,
    name="garden.jpg",
    size=48_213,
    content_type="image/jpeg",
)


async def _accepted(engine: AsyncEngine) -> UUID:
    rex = await _seed_rex(engine, "reserve")
    request = _request(rex, BRUNO, S.ACCEPTED)
    await _save(engine, request)
    return request.id


async def _share(engine: AsyncEngine, request: UUID) -> Message:
    message = Message.share(
        application_id=request, sender_id=UUID(BRUNO["sub"]), attachment=PHOTO, at=NOW
    )
    async with async_sessionmaker(engine).begin() as session:
        await MessageRepository(session).add(message)
    return message


async def test_a_shared_file_is_kept_and_read_back(engine: AsyncEngine) -> None:
    request = await _accepted(engine)
    message = await _share(engine, request)

    async with async_sessionmaker(engine)() as session:
        view = await MessageRepository(session).get_view(message.id)

    assert view is not None
    assert view.kind is MessageKind.PHOTO
    assert view.body is None
    assert view.file_name == "garden.jpg"
    assert view.file_size == 48_213
    assert view.content_type == "image/jpeg"
    assert view.file_key == KEY


async def test_old_text_messages_read_as_text(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted(engine)

    sent = await client.post(
        f"/applications/{request}/messages",
        json={"body": "Hello"},
        headers=_bearer(issuer.token(**BRUNO)),
    )

    assert sent.status_code == 201
    assert sent.json()["kind"] == "text"
    assert sent.json()["body"] == "Hello"
    assert sent.json()["file"] is None


async def test_the_conversation_shows_a_file_but_never_its_key(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted(engine)
    await _share(engine, request)

    response = await client.get(
        f"/applications/{request}/messages", headers=_bearer(issuer.token(**ANA))
    )

    assert response.status_code == 200
    (message,) = response.json()
    assert message["kind"] == "photo"
    assert message["body"] is None
    assert message["file"] == {
        "name": "garden.jpg",
        "size": 48_213,
        "content_type": "image/jpeg",
        "available": True,
    }
    assert KEY not in response.text


@pytest.mark.parametrize(
    ("kind", "body", "key"),
    [
        ("text", None, None),  # text without text
        ("text", "Hello", KEY),  # text with a file
        ("photo", "Hello", KEY),  # a file with text
        ("photo", None, None),  # a file without its key
        ("video", None, KEY),  # an unknown kind
    ],
)
async def test_the_database_refuses_a_mixed_or_empty_message(
    engine: AsyncEngine, kind: str, body: str | None, key: str | None
) -> None:
    request = await _accepted(engine)
    has_file = key is not None

    with pytest.raises(IntegrityError):
        async with engine.begin() as conn:
            await conn.execute(
                text(
                    """
                    INSERT INTO patas.messages (id, application_id, sender_id, kind,
                        body, file_key, file_name, file_size, content_type, sent_at)
                    VALUES (gen_random_uuid(), :application_id, :sender_id, :kind,
                        :body, :key, :name, :size, :content_type, :sent_at)
                    """
                ),
                {
                    "application_id": request,
                    "sender_id": UUID(BRUNO["sub"]),
                    "kind": kind,
                    "body": body,
                    "key": key,
                    "name": "garden.jpg" if has_file else None,
                    "size": 10 if has_file else None,
                    "content_type": "image/jpeg" if has_file else None,
                    "sent_at": NOW,
                },
            )


async def test_the_live_notice_says_what_kind_of_message_arrived(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    live: RecordingPublisher,
) -> None:
    request = await _accepted(engine)

    await client.post(
        f"/applications/{request}/messages",
        json={"body": "Hello"},
        headers=_bearer(issuer.token(**BRUNO)),
    )

    ((name, data),) = live.for_user(ANA["sub"])
    assert name == "message.posted"
    assert data["kind"] == "text"
    assert "body" not in data
