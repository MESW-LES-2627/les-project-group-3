"""US-22: sending a photo or a PDF in a conversation, through the endpoint and the
real database. Ana owns Rex, Bruno's request was accepted, Carla is someone else."""

import io
from urllib.parse import quote
from uuid import UUID, uuid4

import httpx
import pytest
from adoption_endpoint import (
    ANA,
    BRUNO,
    CARLA,
    NOW,
    S,
    _bearer,
    _request,
    _save,
    _seed_rex,
)
from file_store import FailingFileStore, MemoryFileStore
from live import RecordingPublisher
from PIL import Image
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import TokenIssuer

from patas_backend.models.conversation import MAX_FILE_BYTES

PDF = b"%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n"


def _photo() -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (40, 30), "green").save(out, "JPEG")
    return out.getvalue()


async def _send(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    request: UUID,
    data: bytes,
    name: str | None = "garden.jpg",
) -> httpx.Response:
    return await client.post(
        f"/applications/{request}/files",
        content=data,
        headers={
            **_bearer(issuer.token(**who)),
            "Content-Type": "application/octet-stream",
            # In a header, not the address: a name like "Citizen card - Ana.pdf" must
            # not end up in access logs.
            **({"X-File-Name": quote(name)} if name is not None else {}),
        },
    )


async def _with(engine: AsyncEngine, status: S) -> UUID:
    rex = await _seed_rex(engine, "reserve")
    # An adopted request was confirmed by both sides: the database requires it.
    confirmed = (
        {"owner_confirmed_at": NOW, "applicant_confirmed_at": NOW}
        if status is S.ADOPTED
        else {}
    )
    request = _request(rex, BRUNO, status, **confirmed)
    await _save(engine, request)
    return request.id


async def _stored_messages(engine: AsyncEngine) -> int:
    async with engine.connect() as conn:
        return await conn.scalar(text("SELECT count(*) FROM patas.messages")) or 0


async def test_bruno_sends_a_photo_and_both_sides_see_it(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    files: MemoryFileStore,
    live: RecordingPublisher,
) -> None:
    request = await _with(engine, S.ACCEPTED)

    response = await _send(client, issuer, BRUNO, request, _photo())

    assert response.status_code == 201
    sent = response.json()
    assert sent["kind"] == "photo"
    assert sent["body"] is None
    assert sent["sender_id"] == BRUNO["sub"]
    ((key, (data, content_type)),) = files.objects.items()
    assert key.startswith(f"conversations/{request}/")
    assert key.endswith(".jpg")
    assert content_type == "image/jpeg"
    assert sent["file"] == {
        "name": "garden.jpg",
        "size": len(data),
        "content_type": "image/jpeg",
        "available": True,
    }
    assert key not in response.text
    for who in (ANA, BRUNO):
        listed = await client.get(
            f"/applications/{request}/messages", headers=_bearer(issuer.token(**who))
        )
        assert [m["id"] for m in listed.json()] == [sent["id"]]
        assert key not in listed.text
    ((name, notice),) = live.for_user(ANA["sub"])
    assert name == "message.posted"
    assert notice["kind"] == "photo"
    assert key not in str(notice)


async def test_a_pdf_is_kept_unchanged(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    files: MemoryFileStore,
) -> None:
    request = await _with(engine, S.ACCEPTED)

    response = await _send(client, issuer, ANA, request, PDF, "vaccines.pdf")

    assert response.status_code == 201
    assert response.json()["kind"] == "document"
    assert response.json()["file"]["name"] == "vaccines.pdf"
    ((key, stored),) = files.objects.items()
    assert key.endswith(".pdf")
    assert stored == (PDF, "application/pdf")


async def test_a_file_without_a_name_gets_one(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _with(engine, S.ACCEPTED)

    response = await _send(client, issuer, BRUNO, request, _photo(), name=None)

    assert response.status_code == 201
    assert response.json()["file"]["name"] == "photo.jpg"


@pytest.mark.parametrize(
    "data",
    [b"hello", b"", PDF + b"0" * MAX_FILE_BYTES],
    ids=["not-a-photo-or-pdf", "empty", "over-4-mb"],
)
async def test_a_refused_file_is_422_and_nothing_is_kept(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    files: MemoryFileStore,
    live: RecordingPublisher,
    data: bytes,
) -> None:
    request = await _with(engine, S.ACCEPTED)

    response = await _send(client, issuer, BRUNO, request, data)

    assert response.status_code == 422
    assert files.objects == {}
    assert await _stored_messages(engine) == 0
    assert live.sent == []


async def test_someone_else_gets_404_and_nothing_is_kept(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    files: MemoryFileStore,
) -> None:
    request = await _with(engine, S.ACCEPTED)

    response = await _send(client, issuer, CARLA, request, _photo())

    assert response.status_code == 404
    assert files.objects == {}
    assert await _stored_messages(engine) == 0


async def test_an_unknown_request_is_404(
    client: httpx.AsyncClient, issuer: TokenIssuer
) -> None:
    response = await _send(client, issuer, BRUNO, uuid4(), _photo())

    assert response.status_code == 404


@pytest.mark.parametrize("status", [S.OPEN, S.DECLINED, S.ADOPTED])
async def test_a_request_that_is_not_accepted_refuses_files(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    files: MemoryFileStore,
    status: S,
) -> None:
    request = await _with(engine, status)

    response = await _send(client, issuer, BRUNO, request, _photo())

    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "conversation_closed"
    assert files.objects == {}
    assert await _stored_messages(engine) == 0


class TestWhenStorageFails:
    @pytest.fixture
    def files(self) -> MemoryFileStore:
        return FailingFileStore()

    async def test_the_file_is_not_sent_and_nothing_is_announced(
        self,
        client: httpx.AsyncClient,
        issuer: TokenIssuer,
        engine: AsyncEngine,
        live: RecordingPublisher,
    ) -> None:
        request = await _with(engine, S.ACCEPTED)

        response = await _send(client, issuer, BRUNO, request, _photo())

        assert response.status_code == 503
        assert await _stored_messages(engine) == 0
        assert live.sent == []


class TestWhenStorageIsNotSetUp:
    @pytest.fixture
    def files(self) -> None:
        # No store given: the app builds one from settings, which have no R2 keys.
        return None

    async def test_sending_a_file_is_503(
        self, client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
    ) -> None:
        request = await _with(engine, S.ACCEPTED)

        response = await _send(client, issuer, BRUNO, request, _photo())

        assert response.status_code == 503
        assert await _stored_messages(engine) == 0


async def test_the_name_travels_in_a_header_and_keeps_its_accents(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _with(engine, S.ACCEPTED)

    response = await _send(
        client, issuer, BRUNO, request, PDF, "Cartão de vacinação.pdf"
    )

    assert response.status_code == 201
    assert response.json()["file"]["name"] == "Cartão de vacinação.pdf"
