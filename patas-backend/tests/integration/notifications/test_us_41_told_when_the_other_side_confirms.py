"""US-41 (#158): be told when the other side confirms the handover.

One test per acceptance criterion, through the endpoints to the real database. Ana
owns Rex and has accepted Bruno's request; each side confirms the handover once.
"""

from uuid import UUID

import httpx
import pytest
from adoption_endpoint import ANA, BRUNO, S, _bearer, _request, _save, _seed_rex
from live import RecordingPublisher
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import TokenIssuer

SIDES = [(ANA, BRUNO), (BRUNO, ANA)]
# The confirmation time of each side, as the request page reads it.
CONFIRMED_AT = {"Ana": "owner_confirmed_at", "Bruno": "applicant_confirmed_at"}


async def _accepted(engine: AsyncEngine) -> UUID:
    rex = await _seed_rex(engine, "reserve")
    request = _request(rex, BRUNO, S.ACCEPTED)
    await _save(engine, request)
    return request.id


async def _confirm_handover(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    request: UUID,
) -> httpx.Response:
    return await client.post(
        f"/applications/{request}/confirm-handover",
        headers=_bearer(issuer.token(**who)),
    )


async def _confirm(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    request: UUID,
) -> None:
    response = await _confirm_handover(client, issuer, who, request)
    assert response.status_code == 200, response.text


async def _inbox(
    client: httpx.AsyncClient, issuer: TokenIssuer, who: dict[str, str]
) -> dict:
    response = await client.get(
        "/me/notifications", headers=_bearer(issuer.token(**who))
    )
    assert response.status_code == 200, response.text
    return response.json()


def _of_kind(inbox: dict, kind: str) -> list[dict]:
    return [n for n in inbox["notifications"] if n["kind"] == kind]


@pytest.mark.parametrize(("first", "other"), SIDES)
async def test_us_41_the_other_side_is_told_and_the_one_who_confirmed_is_not(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    first: dict[str, str],
    other: dict[str, str],
) -> None:
    request = await _accepted(engine)

    # When one side confirms the handover
    await _confirm(client, issuer, first, request)

    # Then the other side gets a notification about it
    inbox = await _inbox(client, issuer, other)
    assert inbox["unread_count"] == 1
    (item,) = inbox["notifications"]
    assert item["kind"] == "handover_confirmed"
    assert item["application_id"] == str(request)
    assert item["animal_name"] == "Rex"
    assert item["other_name"] == first["name"]
    # And the one who confirmed is not told about it
    assert await _inbox(client, issuer, first) == {
        "unread_count": 0,
        "notifications": [],
    }


@pytest.mark.parametrize(("first", "other"), SIDES)
async def test_us_41_opening_it_leads_to_the_request_where_they_can_confirm(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    first: dict[str, str],
    other: dict[str, str],
) -> None:
    request = await _accepted(engine)
    await _confirm(client, issuer, first, request)
    (item,) = _of_kind(await _inbox(client, issuer, other), "handover_confirmed")

    # When the other side opens the notification
    opened = await client.post(
        f"/me/notifications/{item['id']}/read", headers=_bearer(issuer.token(**other))
    )
    assert opened.status_code == 200
    assert opened.json()["application_id"] == str(request)

    # Then its request shows the first side confirmed, and it has not yet
    page = await client.get(
        f"/applications/{request}", headers=_bearer(issuer.token(**other))
    )
    assert page.status_code == 200
    seen = page.json()["request"]
    assert seen["status"] == "accepted"
    assert seen[CONFIRMED_AT[first["name"]]] is not None
    assert seen[CONFIRMED_AT[other["name"]]] is None
    # And confirming from there completes the adoption
    await _confirm(client, issuer, other, request)


@pytest.mark.parametrize(("first", "other"), SIDES)
async def test_us_41_the_second_confirmation_only_tells_both_of_the_adoption(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    first: dict[str, str],
    other: dict[str, str],
) -> None:
    request = await _accepted(engine)
    await _confirm(client, issuer, first, request)

    # When the other side confirms too
    await _confirm(client, issuer, other, request)

    # Then each side has the adoption notification, and the first side was never
    # told that the other confirmed
    first_inbox = await _inbox(client, issuer, first)
    assert [n["kind"] for n in first_inbox["notifications"]] == ["request_adopted"]
    other_inbox = await _inbox(client, issuer, other)
    assert [n["kind"] for n in other_inbox["notifications"]] == [
        "request_adopted",
        "handover_confirmed",
    ]


async def test_us_41_a_repeated_confirmation_tells_nobody_again(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted(engine)
    await _confirm(client, issuer, ANA, request)

    again = await _confirm_handover(client, issuer, ANA, request)

    assert again.status_code == 409
    assert (await _inbox(client, issuer, BRUNO))["unread_count"] == 1
    assert (await _inbox(client, issuer, ANA))["unread_count"] == 0


async def test_us_41_the_other_side_s_open_page_is_told_to_refresh(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    live: RecordingPublisher,
) -> None:
    request = await _accepted(engine)

    await _confirm(client, issuer, ANA, request)

    # Both pages, so Bruno's shows that Ana confirmed without reloading
    for who in (ANA, BRUNO):
        assert live.named(who["sub"], "request.changed") == [
            {"application_id": str(request), "status": "accepted"}
        ]
