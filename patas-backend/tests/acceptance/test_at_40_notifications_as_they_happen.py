"""AT-40: new notifications reach their recipient as they happen (US-39).

Every test goes through the endpoints to the real database; Ably is replaced by a
publisher that remembers what it was asked to send. Ana owns Rex, Bruno asks for him.
Whoever acts is never told about their own action.
"""

from uuid import UUID

import httpx
from adoption_endpoint import ANA, BRUNO, _bearer, _seed_rex
from live import RecordingPublisher
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import TokenIssuer

HOUSE = {
    "housing": "house_with_yard",
    "activity": "high",
    "time_away": "half_day",
    "experience": "experienced",
    "has_children": True,
    "has_dogs": True,
    "has_cats": False,
}

NOTICE = "notification.created"


def _notices(live: RecordingPublisher, who: dict[str, str]) -> list[dict]:
    return [data for name, data in live.for_user(who["sub"]) if name == NOTICE]


async def _bruno_requests_rex(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> UUID:
    rex = await _seed_rex(engine)
    bruno = _bearer(issuer.token(**BRUNO))
    profile = await client.put("/me/matchmaker-profile", json=HOUSE, headers=bruno)
    assert profile.status_code == 200
    sent = await client.post(
        f"/animals/{rex.id}/applications",
        json={"note": "I have a garden."},
        headers=bruno,
    )
    assert sent.status_code == 201, sent.text
    return UUID(sent.json()["id"])


async def _act(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    application_id: UUID,
    action: str,
) -> None:
    response = await client.post(
        f"/applications/{application_id}/{action}",
        headers=_bearer(issuer.token(**who)),
    )
    assert response.status_code == 200, response.text


async def _say(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    application_id: UUID,
    body: str,
) -> None:
    sent = await client.post(
        f"/applications/{application_id}/messages",
        json={"body": body},
        headers=_bearer(issuer.token(**who)),
    )
    assert sent.status_code == 201, sent.text


async def _inbox(
    client: httpx.AsyncClient, issuer: TokenIssuer, who: dict[str, str]
) -> dict:
    response = await client.get(
        "/me/notifications", headers=_bearer(issuer.token(**who))
    )
    assert response.status_code == 200, response.text
    return response.json()


async def test_at_40_ana_is_told_at_once_that_bruno_asked_for_rex(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    live: RecordingPublisher,
) -> None:
    # When Bruno sends a request for Rex
    request = await _bruno_requests_rex(client, issuer, engine)

    # Then Ana's channel gets the new notification, as her list shows it
    (notice,) = _notices(live, ANA)
    (item,) = (await _inbox(client, issuer, ANA))["notifications"]
    assert notice == {
        "id": item["id"],
        "kind": "request_received",
        "application_id": str(request),
        "animal_name": "Rex",
        "other_name": "Bruno",
        "other_username": item["other_username"],
        "created_at": item["created_at"],
        "unread_count": 1,
    }
    # And Bruno is not told about his own request
    assert _notices(live, BRUNO) == []


async def test_at_40_bruno_is_told_at_once_when_ana_answers(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    live: RecordingPublisher,
) -> None:
    request = await _bruno_requests_rex(client, issuer, engine)

    await _act(client, issuer, ANA, request, "accept")

    (accepted,) = _notices(live, BRUNO)
    assert accepted["kind"] == "request_accepted"
    assert accepted["other_name"] == "Ana"
    assert accepted["unread_count"] == 1
    # Ana only had the request
    assert [n["kind"] for n in _notices(live, ANA)] == ["request_received"]

    await _act(client, issuer, ANA, request, "decline")

    assert [n["kind"] for n in _notices(live, BRUNO)] == [
        "request_accepted",
        "request_declined",
    ]
    assert _notices(live, BRUNO)[-1]["unread_count"] == 2


async def test_at_40_each_message_is_told_and_points_at_the_one_unread_notification(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    live: RecordingPublisher,
) -> None:
    request = await _bruno_requests_rex(client, issuer, engine)
    await _act(client, issuer, ANA, request, "accept")

    # When Bruno writes twice before Ana opens anything
    await _say(client, issuer, BRUNO, request, "Can I visit on Saturday?")
    await _say(client, issuer, BRUNO, request, "Or Sunday?")

    # Then Ana is told twice, both times about the same unread notification
    first, second = [n for n in _notices(live, ANA) if n["kind"] == "message_posted"]
    assert first["id"] == second["id"]
    (stored,) = [
        n
        for n in (await _inbox(client, issuer, ANA))["notifications"]
        if n["kind"] == "message_posted"
    ]
    assert second["id"] == stored["id"]
    # And the count does not grow with the second message
    assert first["unread_count"] == second["unread_count"] == 2
    # Bruno is told nothing about his own messages
    assert [n["kind"] for n in _notices(live, BRUNO)] == ["request_accepted"]
