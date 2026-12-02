"""US-38: the private log, through the endpoints and the real database. Ana owns
Rex, Bruno's request was accepted, and Carla is someone else."""

from uuid import UUID, uuid4

import httpx
import pytest
from adoption_endpoint import (
    ANA,
    BRUNO,
    S,
    _bearer,
    _request,
    _save,
    _seed_animal,
    _seed_rex,
)
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import TokenIssuer


def _log(application_id: UUID) -> str:
    return f"/applications/{application_id}/log"


async def _write(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    application_id: UUID,
    payload: dict[str, object],
) -> httpx.Response:
    return await client.post(
        _log(application_id), json=payload, headers=_bearer(issuer.token(**who))
    )


async def _stored_count(engine: AsyncEngine) -> int:
    async with engine.connect() as conn:
        return await conn.scalar(text("SELECT count(*) FROM patas.log_entries")) or 0


async def _accepted(engine: AsyncEngine) -> UUID:
    rex = await _seed_rex(engine, "reserve")
    request = _request(rex, BRUNO, S.ACCEPTED)
    await _save(engine, request)
    return request.id


async def test_a_request_never_accepted_has_no_log(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_rex(engine)
    request = _request(rex, BRUNO)  # still open
    await _save(engine, request)

    for who in (ANA, BRUNO):
        read = await client.get(_log(request.id), headers=_bearer(issuer.token(**who)))
        written = await _write(
            client, issuer, who, request.id, {"entry_date": "2026-12-02", "body": "x"}
        )
        assert read.status_code == 404
        assert written.status_code == 404
    assert await _stored_count(engine) == 0


async def test_an_unknown_request_has_no_log(
    client: httpx.AsyncClient, issuer: TokenIssuer
) -> None:
    response = await client.get(_log(uuid4()), headers=_bearer(issuer.token(**ANA)))
    assert response.status_code == 404


@pytest.mark.parametrize(
    "payload",
    [
        {"entry_date": "2026-12-02", "body": "   "},
        {"entry_date": "2026-12-02", "body": "x" * 2001},
        {"body": "no date"},
        {"entry_date": "not a date", "body": "x"},
        {"entry_date": "2026-12-02", "body": "x", "author_id": BRUNO["sub"]},
    ],
)
async def test_an_invalid_entry_is_refused(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    payload: dict[str, object],
) -> None:
    request = await _accepted(engine)

    response = await _write(client, issuer, ANA, request, payload)

    assert response.status_code == 422
    assert await _stored_count(engine) == 0


async def test_an_edit_with_an_invalid_text_leaves_the_entry_as_it_was(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted(engine)
    entry = (
        await _write(
            client, issuer, ANA, request, {"entry_date": "2026-12-02", "body": "Kept"}
        )
    ).json()
    ana = _bearer(issuer.token(**ANA))

    for body in ("   ", "x" * 2001):
        response = await client.put(
            f"{_log(request)}/{entry['id']}",
            json={"entry_date": "2026-12-03", "body": body},
            headers=ana,
        )
        assert response.status_code == 422

    entries = (await client.get(_log(request), headers=ana)).json()
    assert [(e["entry_date"], e["body"]) for e in entries] == [("2026-12-02", "Kept")]


async def test_2000_characters_are_allowed(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted(engine)

    response = await _write(
        client, issuer, ANA, request, {"entry_date": "2026-12-02", "body": "x" * 2000}
    )

    assert response.status_code == 201


async def test_an_entry_of_another_request_is_not_found_through_this_one(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Ana has two accepted requests: Bruno's for Rex and Bruno's for Luna
    first = await _accepted(engine)
    luna = await _seed_animal(engine, "Luna", "reserve")
    second = _request(luna, BRUNO, S.ACCEPTED)
    await _save(engine, second)
    entry = (
        await _write(
            client, issuer, ANA, second.id, {"entry_date": "2026-12-02", "body": "Luna"}
        )
    ).json()
    ana = _bearer(issuer.token(**ANA))

    changed = await client.put(
        f"{_log(first)}/{entry['id']}",
        json={"entry_date": "2026-12-02", "body": "Moved"},
        headers=ana,
    )
    deleted = await client.delete(f"{_log(first)}/{entry['id']}", headers=ana)
    unknown = await client.delete(f"{_log(first)}/{uuid4()}", headers=ana)

    assert changed.status_code == 404
    assert deleted.status_code == 404
    assert unknown.status_code == 404
    entries = (await client.get(_log(second.id), headers=ana)).json()
    assert [e["body"] for e in entries] == ["Luna"]


@pytest.mark.parametrize("action", ["decline", "withdraw"])
async def test_a_log_ended_without_adoption_still_reads_but_does_not_change(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine, action: str
) -> None:
    request = await _accepted(engine)
    entry = (
        await _write(
            client, issuer, BRUNO, request, {"entry_date": "2026-12-02", "body": "Kept"}
        )
    ).json()
    actor = ANA if action == "decline" else BRUNO
    ended = await client.post(
        f"/applications/{request}/{action}", headers=_bearer(issuer.token(**actor))
    )
    assert ended.status_code == 200, ended.text
    bruno = _bearer(issuer.token(**BRUNO))

    read = await client.get(_log(request), headers=bruno)
    added = await _write(
        client, issuer, BRUNO, request, {"entry_date": "2026-12-03", "body": "Late"}
    )
    changed = await client.put(
        f"{_log(request)}/{entry['id']}",
        json={"entry_date": "2026-12-02", "body": "Changed"},
        headers=bruno,
    )
    deleted = await client.delete(f"{_log(request)}/{entry['id']}", headers=bruno)

    assert [e["body"] for e in read.json()] == ["Kept"]
    for response in (added, changed, deleted):
        assert response.status_code == 409
        assert response.json()["detail"]["code"] == "conversation_closed"
    assert await _stored_count(engine) == 1
