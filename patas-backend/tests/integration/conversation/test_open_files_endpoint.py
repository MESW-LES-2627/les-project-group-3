"""US-22: opening a file of a conversation, through the endpoint and the real
database. Ana owns Rex, Bruno's request was accepted, Carla is someone else."""

from urllib.parse import quote
from uuid import UUID, uuid4

import httpx
import pytest
from adoption_endpoint import ANA, BRUNO, S, _bearer, _request, _save, _seed_rex
from file_store import MemoryFileStore, UnreadableFileStore
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import TokenIssuer

PDF = b"%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n"


async def _accepted(engine: AsyncEngine) -> UUID:
    rex = await _seed_rex(engine, "reserve")
    request = _request(rex, BRUNO, S.ACCEPTED)
    await _save(engine, request)
    return request.id


async def _send(
    client: httpx.AsyncClient, issuer: TokenIssuer, request: UUID, name: str
) -> str:
    response = await client.post(
        f"/applications/{request}/files",
        content=PDF,
        headers={
            **_bearer(issuer.token(**BRUNO)),
            "Content-Type": "application/octet-stream",
            "X-File-Name": quote(name),
        },
    )
    assert response.status_code == 201, response.text
    message_id: str = response.json()["id"]
    return message_id


async def _open(
    client: httpx.AsyncClient, issuer: TokenIssuer, request: UUID, message_id: object
) -> httpx.Response:
    return await client.get(
        f"/applications/{request}/files/{message_id}",
        headers=_bearer(issuer.token(**ANA)),
    )


async def test_the_file_is_served_privately_and_never_sniffed(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted(engine)
    message = await _send(client, issuer, request, "vaccines.pdf")

    response = await _open(client, issuer, request, message)

    assert response.status_code == 200
    assert response.headers["cache-control"] == "private, no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["content-disposition"] == (
        "inline; filename=\"vaccines.pdf\"; filename*=UTF-8''vaccines.pdf"
    )


async def test_an_odd_file_name_cannot_break_the_header(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted(engine)
    message = await _send(client, issuer, request, 'boletim "Rex"\r\nX-Evil: 1.pdf')

    response = await _open(client, issuer, request, message)

    assert response.status_code == 200
    assert "x-evil" not in response.headers
    disposition = response.headers["content-disposition"]
    assert disposition.startswith('inline; filename="boletim _Rex_X-Evil: 1.pdf";')
    assert "filename*=UTF-8''boletim%20%22Rex%22X-Evil%3A%201.pdf" in disposition


async def test_accents_survive_in_the_encoded_name(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted(engine)
    message = await _send(client, issuer, request, "vacinação.pdf")

    response = await _open(client, issuer, request, message)

    disposition = response.headers["content-disposition"]
    assert 'filename="vacina__o.pdf"' in disposition
    assert "filename*=UTF-8''vacina%C3%A7%C3%A3o.pdf" in disposition


async def test_a_text_message_has_no_file(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted(engine)
    sent = await client.post(
        f"/applications/{request}/messages",
        json={"body": "Hello"},
        headers=_bearer(issuer.token(**BRUNO)),
    )

    assert (await _open(client, issuer, request, sent.json()["id"])).status_code == 404


async def test_an_unknown_message_is_404(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted(engine)

    assert (await _open(client, issuer, request, uuid4())).status_code == 404


async def test_a_file_of_another_conversation_is_404(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Ana is a side of both requests, but a file belongs to one conversation.
    first = await _accepted(engine)
    message = await _send(client, issuer, first, "vaccines.pdf")
    rex = await _seed_rex(engine, "reserve")
    other = _request(rex, BRUNO, S.ACCEPTED)
    await _save(engine, other)

    assert (await _open(client, issuer, other.id, message)).status_code == 404


async def test_a_file_missing_from_storage_is_404(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    files: MemoryFileStore,
) -> None:
    request = await _accepted(engine)
    message = await _send(client, issuer, request, "vaccines.pdf")
    files.objects.clear()

    assert (await _open(client, issuer, request, message)).status_code == 404


class TestWhenStorageFailsToRead:
    @pytest.fixture
    def files(self) -> MemoryFileStore:
        return UnreadableFileStore()

    async def test_opening_is_503(
        self, client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
    ) -> None:
        request = await _accepted(engine)
        message = await _send(client, issuer, request, "vaccines.pdf")

        assert (await _open(client, issuer, request, message)).status_code == 503
