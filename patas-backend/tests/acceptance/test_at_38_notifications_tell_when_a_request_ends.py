"""AT-38 (#156): notifications tell when a request ends (US-40, #157).

One test per scenario, through the endpoints to the real database. The requests,
answers, handovers and unpublishing that end the requests go through their own
endpoints. Ana owns Rex, and Bruno and Carla ask for him.

Scenario 2 follows the team's rewording (ADR 0045): Bruno's request is closed when
the adoption of Rex is completed, not when Carla's request is accepted.
"""

from uuid import UUID

import httpx
from adoption_endpoint import ANA, BRUNO, CARLA, _bearer, _seed_rex
from sqlalchemy.ext.asyncio import AsyncEngine
from test_at_36_notifications_about_my_requests import HOUSE, _act, _inbox, _of_kind
from token_issuer import TokenIssuer


async def _asks_for(
    client: httpx.AsyncClient, issuer: TokenIssuer, who: dict[str, str], rex_id: UUID
) -> UUID:
    bearer = _bearer(issuer.token(**who))
    profile = await client.put("/me/matchmaker-profile", json=HOUSE, headers=bearer)
    assert profile.status_code == 200, profile.text
    sent = await client.post(
        f"/animals/{rex_id}/applications",
        json={"note": "I have a garden."},
        headers=bearer,
    )
    assert sent.status_code == 201, sent.text
    return UUID(sent.json()["id"])


async def _ok(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    application_id: UUID,
    action: str,
) -> None:
    response = await _act(client, issuer, who, application_id, action)
    assert response.status_code == 200, response.text


async def _status_seen_by(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    application_id: UUID,
) -> str:
    # The request page reads this: the notification leads there.
    response = await client.get(
        f"/applications/{application_id}", headers=_bearer(issuer.token(**who))
    )
    assert response.status_code == 200, response.text
    return response.json()["request"]["status"]


async def test_at_38_bruno_withdraws_and_ana_is_told(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Given Bruno has a request for Rex
    rex = await _seed_rex(engine)
    request = await _asks_for(client, issuer, BRUNO, rex.id)

    # When Bruno withdraws it
    await _ok(client, issuer, BRUNO, request, "withdraw")

    # Then Ana gets a notification about it
    (item,) = _of_kind(await _inbox(client, issuer, ANA), "request_withdrawn")
    assert item["application_id"] == str(request)
    assert item["animal_name"] == "Rex"
    assert item["other_name"] == "Bruno"
    assert item["read_at"] is None
    # And Bruno is not told about his own withdrawal
    assert await _inbox(client, issuer, BRUNO) == {
        "unread_count": 0,
        "notifications": [],
    }


async def test_at_38_the_adoption_by_carla_closes_bruno_s_request_and_tells_him(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Given Bruno and Carla both asked for Rex, and Ana accepted Carla
    rex = await _seed_rex(engine)
    from_bruno = await _asks_for(client, issuer, BRUNO, rex.id)
    from_carla = await _asks_for(client, issuer, CARLA, rex.id)
    await _ok(client, issuer, ANA, from_carla, "accept")

    # When Ana and Carla complete the adoption of Rex
    await _ok(client, issuer, ANA, from_carla, "confirm-handover")
    await _ok(client, issuer, CARLA, from_carla, "confirm-handover")

    # Then Bruno's open request is closed, and he gets one notification about it
    assert await _status_seen_by(client, issuer, BRUNO, from_bruno) == "closed"
    inbox = await _inbox(client, issuer, BRUNO)
    assert inbox["unread_count"] == 1
    (item,) = inbox["notifications"]
    assert item["kind"] == "request_closed"
    assert item["application_id"] == str(from_bruno)
    assert item["animal_name"] == "Rex"
    assert item["other_name"] == "Ana"
    # And nobody else is told that Bruno's request was closed
    for who in (ANA, CARLA):
        assert _of_kind(await _inbox(client, issuer, who), "request_closed") == []


async def test_at_38_unpublishing_rex_tells_everyone_with_an_open_request(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Given Bruno and Carla have open requests for Rex
    rex = await _seed_rex(engine)
    requests = {
        "Bruno": await _asks_for(client, issuer, BRUNO, rex.id),
        "Carla": await _asks_for(client, issuer, CARLA, rex.id),
    }

    # When Ana unpublishes Rex
    response = await client.post(
        f"/animals/{rex.id}/unpublish", headers=_bearer(issuer.token(**ANA))
    )
    assert response.status_code == 200, response.text

    # Then each of them gets a notification that their request was closed
    for who in (BRUNO, CARLA):
        (item,) = _of_kind(await _inbox(client, issuer, who), "request_closed")
        assert item["application_id"] == str(requests[who["name"]])
        assert item["other_name"] == "Ana"
        assert await _status_seen_by(client, issuer, who, requests[who["name"]]) == (
            "closed"
        )
    # And Ana, who unpublished, is not told
    assert _of_kind(await _inbox(client, issuer, ANA), "request_closed") == []


async def test_at_38_when_both_confirm_the_handover_both_are_told_rex_was_adopted(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Given Ana accepted Bruno's request for Rex
    rex = await _seed_rex(engine)
    request = await _asks_for(client, issuer, BRUNO, rex.id)
    await _ok(client, issuer, ANA, request, "accept")

    # When Ana and Bruno both confirm the handover
    await _ok(client, issuer, ANA, request, "confirm-handover")
    await _ok(client, issuer, BRUNO, request, "confirm-handover")

    # Then both get one notification that Rex was adopted
    for who, other in ((ANA, "Bruno"), (BRUNO, "Ana")):
        (item,) = _of_kind(await _inbox(client, issuer, who), "request_adopted")
        assert item["application_id"] == str(request)
        assert item["animal_name"] == "Rex"
        assert item["other_name"] == other
        assert item["read_at"] is None
