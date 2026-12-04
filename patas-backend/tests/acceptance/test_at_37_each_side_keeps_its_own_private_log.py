"""AT-37 (US-38): each side keeps its own private log.

Every test goes through the endpoints to the real database. Ana owns Rex, Bruno's
request is the one Ana accepts, and Carla is someone else. The "Upcoming" grouping
of future entries is the page's (frontend tests); here a future date is just kept.
"""

from typing import Any
from uuid import UUID

import httpx
from adoption_endpoint import ANA, BRUNO, CARLA, _bearer, _request, _save, _seed_rex
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import TokenIssuer


def _log(application_id: UUID) -> str:
    return f"/applications/{application_id}/log"


def _entry(application_id: UUID, entry_id: str) -> str:
    return f"{_log(application_id)}/{entry_id}"


async def _write(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    application_id: UUID,
    entry_date: str,
    body: str,
) -> httpx.Response:
    return await client.post(
        _log(application_id),
        json={"entry_date": entry_date, "body": body},
        headers=_bearer(issuer.token(**who)),
    )


async def _read(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    application_id: UUID,
) -> httpx.Response:
    return await client.get(_log(application_id), headers=_bearer(issuer.token(**who)))


async def _ana_accepts_bruno(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> UUID:
    rex = await _seed_rex(engine)
    request = _request(rex, BRUNO)
    await _save(engine, request)
    response = await client.post(
        f"/applications/{request.id}/accept", headers=_bearer(issuer.token(**ANA))
    )
    assert response.status_code == 200, response.text
    return request.id


def _bodies(response: httpx.Response) -> list[str]:
    entries: list[dict[str, Any]] = response.json()
    return [entry["body"] for entry in entries]


async def test_at_37_ana_adds_an_entry_and_it_stays_after_reloading(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Given Ana accepted Bruno's request for Rex
    request = await _ana_accepts_bruno(client, issuer, engine)

    # When Ana adds a note about today and a reminder for later
    note = await _write(
        client, issuer, ANA, request, "2026-12-02", "  Bruno has a garden  "
    )
    reminder = await _write(client, issuer, ANA, request, "2026-12-06", "Vet at 10h")
    assert note.status_code == 201, note.text
    assert reminder.status_code == 201, reminder.text
    assert note.json()["body"] == "Bruno has a garden"

    # Then both are there when she reloads, newest date first
    reloaded = await _read(client, issuer, ANA, request)
    assert reloaded.status_code == 200
    assert [(e["entry_date"], e["body"]) for e in reloaded.json()] == [
        ("2026-12-06", "Vet at 10h"),
        ("2026-12-02", "Bruno has a garden"),
    ]


async def test_at_37_ana_edits_and_deletes_her_entries(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _ana_accepts_bruno(client, issuer, engine)
    first = (await _write(client, issuer, ANA, request, "2026-12-01", "Call")).json()
    second = (await _write(client, issuer, ANA, request, "2026-12-02", "Visit")).json()

    edited = await client.put(
        _entry(request, first["id"]),
        json={"entry_date": "2026-11-30", "body": "Called Bruno"},
        headers=_bearer(issuer.token(**ANA)),
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["entry_date"] == "2026-11-30"

    deleted = await client.delete(
        _entry(request, second["id"]), headers=_bearer(issuer.token(**ANA))
    )
    assert deleted.status_code == 204

    assert _bodies(await _read(client, issuer, ANA, request)) == ["Called Bruno"]


async def test_at_37_neither_side_sees_the_others_log(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _ana_accepts_bruno(client, issuer, engine)
    anas = (await _write(client, issuer, ANA, request, "2026-12-02", "Ana's")).json()
    await _write(client, issuer, BRUNO, request, "2026-12-02", "Bruno's")

    # Each side reads only its own log
    assert _bodies(await _read(client, issuer, ANA, request)) == ["Ana's"]
    assert _bodies(await _read(client, issuer, BRUNO, request)) == ["Bruno's"]

    # Bruno cannot change or delete Ana's entry: to him it does not exist
    bruno = _bearer(issuer.token(**BRUNO))
    changed = await client.put(
        _entry(request, anas["id"]),
        json={"entry_date": "2026-12-02", "body": "Bruno was here"},
        headers=bruno,
    )
    assert changed.status_code == 404
    gone = await client.delete(_entry(request, anas["id"]), headers=bruno)
    assert gone.status_code == 404
    assert _bodies(await _read(client, issuer, ANA, request)) == ["Ana's"]

    # Carla, who is neither side, finds no log and cannot write one
    assert (await _read(client, issuer, CARLA, request)).status_code == 404
    carla = await _write(client, issuer, CARLA, request, "2026-12-02", "Hi")
    assert carla.status_code == 404


async def test_at_37_after_the_adoption_the_log_reads_but_does_not_change(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _ana_accepts_bruno(client, issuer, engine)
    entry = (await _write(client, issuer, ANA, request, "2026-12-02", "Kept")).json()

    # Given both sides confirmed the handover, so Rex is adopted
    for who in (ANA, BRUNO):
        confirmed = await client.post(
            f"/applications/{request}/confirm-handover",
            headers=_bearer(issuer.token(**who)),
        )
        assert confirmed.status_code == 200, confirmed.text

    # Ana still reads her log
    assert _bodies(await _read(client, issuer, ANA, request)) == ["Kept"]

    # But she can no longer add, change or delete an entry
    ana = _bearer(issuer.token(**ANA))
    added = await _write(client, issuer, ANA, request, "2026-12-03", "Too late")
    changed = await client.put(
        _entry(request, entry["id"]),
        json={"entry_date": "2026-12-02", "body": "Changed"},
        headers=ana,
    )
    deleted = await client.delete(_entry(request, entry["id"]), headers=ana)
    for response in (added, changed, deleted):
        assert response.status_code == 409, response.text
        assert response.json()["detail"]["code"] == "conversation_closed"
    assert _bodies(await _read(client, issuer, ANA, request)) == ["Kept"]
