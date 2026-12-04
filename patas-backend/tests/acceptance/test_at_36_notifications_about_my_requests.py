"""AT-36 (#142): notifications about my requests.

Every test goes through the endpoints to the real database, and the requests,
answers and messages that cause the notifications go through their own endpoints.
Ana owns Rex, Bruno asks for him, and Carla is someone else.
"""

from datetime import datetime
from uuid import UUID

import httpx
from adoption_endpoint import ANA, BRUNO, CARLA, S, _bearer, _request, _save, _seed_rex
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


async def _inbox(
    client: httpx.AsyncClient, issuer: TokenIssuer, who: dict[str, str]
) -> dict:
    response = await client.get(
        "/me/notifications", headers=_bearer(issuer.token(**who))
    )
    assert response.status_code == 200, response.text
    return response.json()


async def _open(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    notification_id: str,
) -> httpx.Response:
    return await client.post(
        f"/me/notifications/{notification_id}/read",
        headers=_bearer(issuer.token(**who)),
    )


async def _ask_for(
    client: httpx.AsyncClient, issuer: TokenIssuer, rex_id: UUID
) -> httpx.Response:
    bruno = _bearer(issuer.token(**BRUNO))
    profile = await client.put("/me/matchmaker-profile", json=HOUSE, headers=bruno)
    assert profile.status_code == 200
    return await client.post(
        f"/animals/{rex_id}/applications",
        json={"note": "I have a garden."},
        headers=bruno,
    )


async def _bruno_requests_rex(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> UUID:
    rex = await _seed_rex(engine)
    sent = await _ask_for(client, issuer, rex.id)
    assert sent.status_code == 201, sent.text
    return UUID(sent.json()["id"])


async def _act(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    application_id: UUID,
    action: str,
) -> httpx.Response:
    return await client.post(
        f"/applications/{application_id}/{action}",
        headers=_bearer(issuer.token(**who)),
    )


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


def _of_kind(inbox: dict, kind: str) -> list[dict]:
    return [n for n in inbox["notifications"] if n["kind"] == kind]


async def test_at_36_bruno_sends_a_request_and_ana_sees_a_new_notification(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Given Ana has nothing new
    rex = await _seed_rex(engine)
    assert (await _inbox(client, issuer, ANA))["unread_count"] == 0

    # When Bruno sends a request for Rex
    sent = await _ask_for(client, issuer, rex.id)
    assert sent.status_code == 201

    # Then Ana sees a new notification and the unread count goes up
    inbox = await _inbox(client, issuer, ANA)
    assert inbox["unread_count"] == 1
    (item,) = inbox["notifications"]
    assert item["kind"] == "request_received"
    assert item["application_id"] == sent.json()["id"]
    assert item["animal_name"] == "Rex"
    assert item["other_name"] == "Bruno"
    assert item["read_at"] is None
    # And Bruno is not told about his own request
    assert await _inbox(client, issuer, BRUNO) == {
        "unread_count": 0,
        "notifications": [],
    }


async def test_at_36_ana_accepts_and_opening_it_takes_bruno_to_his_request(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _bruno_requests_rex(client, issuer, engine)

    # When Ana accepts it
    assert (await _act(client, issuer, ANA, request, "accept")).status_code == 200

    # Then Bruno gets a notification
    inbox = await _inbox(client, issuer, BRUNO)
    assert inbox["unread_count"] == 1
    (item,) = inbox["notifications"]
    assert item["kind"] == "request_accepted"
    assert item["other_name"] == "Ana"
    assert item["application_id"] == str(request)

    # And opening it marks it read and says which request it leads to
    opened = await _open(client, issuer, BRUNO, item["id"])
    assert opened.status_code == 200
    assert opened.json()["application_id"] == str(request)
    assert opened.json()["read_at"] is not None
    # Ana is not told about her own answer: she still has only the request
    assert (await _inbox(client, issuer, ANA))["unread_count"] == 1


async def test_at_36_a_declined_request_tells_bruno(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _bruno_requests_rex(client, issuer, engine)

    assert (await _act(client, issuer, ANA, request, "decline")).status_code == 200

    (item,) = (await _inbox(client, issuer, BRUNO))["notifications"]
    assert item["kind"] == "request_declined"
    assert item["other_name"] == "Ana"
    assert (await _inbox(client, issuer, ANA))["unread_count"] == 1


async def test_at_36_bruno_writes_and_ana_gets_a_notification(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _bruno_requests_rex(client, issuer, engine)
    assert (await _act(client, issuer, ANA, request, "accept")).status_code == 200
    before = (await _inbox(client, issuer, ANA))["unread_count"]

    # When Bruno sends Ana a message
    await _say(client, issuer, BRUNO, request, "Can I visit on Saturday?")

    # Then Ana gets a notification about it, and Bruno does not
    inbox = await _inbox(client, issuer, ANA)
    assert inbox["unread_count"] == before + 1
    (item,) = _of_kind(inbox, "message_posted")
    assert item["other_name"] == "Bruno"
    assert item["application_id"] == str(request)
    assert _of_kind(await _inbox(client, issuer, BRUNO), "message_posted") == []

    # A second message keeps one unread notification for the conversation
    await _say(client, issuer, BRUNO, request, "Or Sunday?")
    inbox = await _inbox(client, issuer, ANA)
    assert inbox["unread_count"] == before + 1
    (moved,) = _of_kind(inbox, "message_posted")
    # and it moves up to the newest message
    assert moved["id"] == item["id"]
    assert datetime.fromisoformat(moved["created_at"]) > datetime.fromisoformat(
        item["created_at"]
    )

    # Once Ana opened it, the next message is new again
    assert (await _open(client, issuer, ANA, item["id"])).status_code == 200
    await _say(client, issuer, BRUNO, request, "Either works.")
    inbox = await _inbox(client, issuer, ANA)
    messages = _of_kind(inbox, "message_posted")
    assert [n["read_at"] is None for n in messages] == [True, False]
    assert inbox["unread_count"] == before + 1


async def test_at_36_ana_writes_and_bruno_gets_a_notification(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _bruno_requests_rex(client, issuer, engine)
    assert (await _act(client, issuer, ANA, request, "accept")).status_code == 200

    # When Ana, the owner, sends Bruno a message
    await _say(client, issuer, ANA, request, "Saturday works for me.")

    # Then Bruno gets a notification about it, and Ana does not
    (item,) = _of_kind(await _inbox(client, issuer, BRUNO), "message_posted")
    assert item["other_name"] == "Ana"
    assert item["application_id"] == str(request)
    assert _of_kind(await _inbox(client, issuer, ANA), "message_posted") == []


async def test_at_36_opening_marks_it_read_and_nobody_sees_another_person_s(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _bruno_requests_rex(client, issuer, engine)
    assert (await _act(client, issuer, ANA, request, "accept")).status_code == 200
    await _say(client, issuer, BRUNO, request, "Hello Ana")
    inbox = await _inbox(client, issuer, ANA)
    assert inbox["unread_count"] == 2
    (received,) = _of_kind(inbox, "request_received")
    (message,) = _of_kind(inbox, "message_posted")

    # When Ana opens one, it is read and the count goes down
    opened = await _open(client, issuer, ANA, received["id"])
    assert opened.status_code == 200
    read_at = opened.json()["read_at"]
    assert read_at is not None
    assert (await _inbox(client, issuer, ANA))["unread_count"] == 1
    # Opening it again changes nothing
    again = await _open(client, issuer, ANA, received["id"])
    assert again.status_code == 200
    assert again.json()["read_at"] == read_at

    # And Carla sees none of them and cannot open one of Ana's
    assert await _inbox(client, issuer, CARLA) == {
        "unread_count": 0,
        "notifications": [],
    }
    assert (await _open(client, issuer, CARLA, message["id"])).status_code == 404
    still = _of_kind(await _inbox(client, issuer, ANA), "message_posted")
    assert still[0]["read_at"] is None


async def test_at_36_a_refused_request_notifies_nobody(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_rex(engine)
    assert (await _ask_for(client, issuer, rex.id)).status_code == 201

    # When Bruno asks again for the same animal, it is refused
    again = await _ask_for(client, issuer, rex.id)
    assert again.status_code == 409
    assert again.json()["detail"]["code"] == "already_requested"

    # Then Ana was told only about the request that was made
    assert (await _inbox(client, issuer, ANA))["unread_count"] == 1


async def test_at_36_a_refused_accept_notifies_nobody(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Given Rex is already reserved for Carla, and Bruno's request is still open
    rex = await _seed_rex(engine, "reserve")
    bruno = _request(rex, BRUNO)
    await _save(engine, _request(rex, CARLA, S.ACCEPTED), bruno)

    # When Ana tries to accept Bruno too, it is refused
    refused = await _act(client, issuer, ANA, bruno.id, "accept")
    assert refused.status_code == 409
    assert refused.json()["detail"]["code"] == "animal_not_available"

    # Then Bruno is told nothing
    assert await _inbox(client, issuer, BRUNO) == {
        "unread_count": 0,
        "notifications": [],
    }
