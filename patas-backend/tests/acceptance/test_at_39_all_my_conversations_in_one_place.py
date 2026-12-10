"""AT-39 (US-43): all my conversations in one place.

Every test goes through the endpoint to the real database. Ana owns Rex and Luna,
Bruno asked for Rex, Carla asked for Luna. Splitting the list into "Active" and
"Ended", and the link to each conversation, are the page's (frontend tests).
"""

from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from adoption_endpoint import (
    ANA,
    BRUNO,
    CARLA,
    S,
    _bearer,
    _request,
    _save,
    _seed_animal,
)
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import TokenIssuer

T0 = datetime(2026, 12, 1, 9, 0, tzinfo=UTC)


async def _conversations(
    client: httpx.AsyncClient, issuer: TokenIssuer, who: dict[str, str]
) -> list[dict[str, Any]]:
    response = await client.get(
        "/me/conversations", headers=_bearer(issuer.token(**who))
    )
    assert response.status_code == 200, response.text
    rows: list[dict[str, Any]] = response.json()
    return rows


async def test_at_39_ana_sees_an_active_and_an_ended_conversation_newest_first(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Given Ana accepted Bruno's request for Rex, and Carla's request for Luna
    # was accepted earlier and then withdrawn
    rex = await _seed_animal(engine, "Rex", "reserve")
    luna = await _seed_animal(engine, "Luna")
    active = _request(rex, BRUNO, S.ACCEPTED, accepted_at=T0 + timedelta(hours=1))
    ended = _request(luna, CARLA, S.WITHDRAWN, accepted_at=T0)
    await _save(engine, active, ended)

    # And Bruno wrote to her
    sent = await client.post(
        f"/applications/{active.id}/messages",
        json={"body": "Can I visit on Saturday?"},
        headers=_bearer(issuer.token(**BRUNO)),
    )
    assert sent.status_code == 201, sent.text

    # When Ana opens her conversations
    rows = await _conversations(client, issuer, ANA)

    # Then both are there, the most recent first, with their status
    assert [row["application_id"] for row in rows] == [str(active.id), str(ended.id)]
    assert [row["status"] for row in rows] == ["accepted", "withdrawn"]
    # And each row has the animal, the other person, her role and the last message
    first = rows[0]
    assert first["animal_name"] == "Rex"
    assert (first["other_name"], first["other_username"]) == ("Bruno", "bruno")
    assert first["my_role"] == "owner"
    assert first["last_message"]["kind"] == "text"
    assert first["last_message"]["body"] == "Can I visit on Saturday?"
    assert rows[1]["last_message"] is None


async def test_at_39_bruno_sees_the_same_conversation_as_the_adopter(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_animal(engine, "Rex", "reserve")
    request = _request(rex, BRUNO, S.ACCEPTED, accepted_at=T0)
    await _save(engine, request)

    [row] = await _conversations(client, issuer, BRUNO)

    assert row["application_id"] == str(request.id)
    assert row["my_role"] == "applicant"
    assert row["other_name"] == "Ana"


async def test_at_39_a_request_never_accepted_has_no_conversation(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_animal(engine, "Rex")
    await _save(engine, _request(rex, BRUNO, S.OPEN))

    assert await _conversations(client, issuer, ANA) == []
    assert await _conversations(client, issuer, BRUNO) == []


async def test_at_39_nobody_sees_another_persons_conversations(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_animal(engine, "Rex", "reserve")
    await _save(engine, _request(rex, BRUNO, S.ACCEPTED, accepted_at=T0))

    assert await _conversations(client, issuer, CARLA) == []


async def test_at_39_signed_out_visitors_get_no_list(client: httpx.AsyncClient) -> None:
    response = await client.get("/me/conversations")

    assert response.status_code == 401
