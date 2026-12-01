"""US-32: the notifications endpoints, through the app and the real database.
Ana owns Rex and Bruno asked for him."""

from datetime import timedelta
from uuid import UUID

import httpx
import pytest
from adoption_endpoint import ANA, BRUNO, NOW, _bearer, _request, _save, _seed_rex
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker
from token_issuer import TokenIssuer

from patas_backend.models.notification import (
    Notification,
    NotificationKind,
    NotificationRepository,
)
from patas_backend.models.user import UserRepository


async def _bruno_asked_for_rex(engine: AsyncEngine) -> UUID:
    rex = await _seed_rex(engine)
    request = _request(rex, BRUNO)
    await _save(engine, request)
    return request.id


async def _add(engine: AsyncEngine, *notifications: Notification) -> None:
    async with async_sessionmaker(engine).begin() as session:
        for notification in notifications:
            await NotificationRepository(session).add(notification)


async def _inbox(
    client: httpx.AsyncClient, issuer: TokenIssuer, who: dict[str, str]
) -> dict:
    response = await client.get(
        "/me/notifications", headers=_bearer(issuer.token(**who))
    )
    assert response.status_code == 200, response.text
    return response.json()


async def test_the_newest_come_first_and_at_most_30_but_all_unread_are_counted(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _bruno_asked_for_rex(engine)
    seeded = [
        Notification.about(
            NotificationKind.REQUEST_ACCEPTED,
            recipient_id=UUID(BRUNO["sub"]),
            application_id=request,
            at=NOW + timedelta(minutes=minute),
        )
        for minute in range(31)
    ]
    await _add(engine, *seeded)

    inbox = await _inbox(client, issuer, BRUNO)

    newest_first = [str(n.id) for n in reversed(seeded)][:30]
    assert [n["id"] for n in inbox["notifications"]] == newest_first
    assert inbox["unread_count"] == 31


async def test_an_older_unread_one_shows_once_the_newer_ones_are_opened(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _bruno_asked_for_rex(engine)
    seeded = [
        Notification.about(
            NotificationKind.REQUEST_ACCEPTED,
            recipient_id=UUID(BRUNO["sub"]),
            application_id=request,
            at=NOW + timedelta(minutes=minute),
        )
        for minute in range(31)
    ]
    await _add(engine, *seeded)

    # When Bruno opens every one he is shown
    for item in (await _inbox(client, issuer, BRUNO))["notifications"]:
        response = await client.post(
            f"/me/notifications/{item['id']}/read",
            headers=_bearer(issuer.token(**BRUNO)),
        )
        assert response.status_code == 200, response.text

    # Then the oldest, still unread, is shown too, so the count can reach zero
    inbox = await _inbox(client, issuer, BRUNO)
    newest_first = [str(n.id) for n in reversed(seeded)]
    assert inbox["unread_count"] == 1
    assert [n["id"] for n in inbox["notifications"]] == [
        *newest_first[:29],
        newest_first[-1],
    ]
    assert inbox["notifications"][-1]["read_at"] is None


async def test_notifications_at_the_same_time_keep_one_order(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _bruno_asked_for_rex(engine)
    seeded = [
        Notification.about(
            NotificationKind.REQUEST_ACCEPTED,
            recipient_id=UUID(BRUNO["sub"]),
            application_id=request,
            at=NOW,
        )
        for _ in range(8)
    ]
    await _add(engine, *seeded)

    inbox = await _inbox(client, issuer, BRUNO)

    by_id = sorted((str(n.id) for n in seeded), reverse=True)
    assert [n["id"] for n in inbox["notifications"]] == by_id


async def test_the_names_shown_are_the_current_ones(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _bruno_asked_for_rex(engine)
    await _add(
        engine,
        Notification.about(
            NotificationKind.REQUEST_RECEIVED,
            recipient_id=UUID(ANA["sub"]),
            application_id=request,
            at=NOW,
        ),
    )

    # When Bruno changes his name after asking
    async with async_sessionmaker(engine).begin() as session:
        users = UserRepository(session)
        bruno = await users.get_for_update(UUID(BRUNO["sub"]))
        bruno.change_name("Bruno Costa")
        await users.update(bruno)

    # Then Ana's notification shows the new name, not a copy of the old one
    (item,) = (await _inbox(client, issuer, ANA))["notifications"]
    assert item["other_name"] == "Bruno Costa"
    assert item["animal_name"] == "Rex"


@pytest.mark.parametrize(
    ("path", "signed_in", "expected"),
    [
        ("/me/notifications/00000000-0000-0000-0000-000000000000/read", True, 404),
        ("/me/notifications/not-a-uuid/read", True, 422),
        ("/me/notifications/00000000-0000-0000-0000-000000000000/read", False, 401),
    ],
)
async def test_opening_an_unknown_or_malformed_id_or_without_a_token(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    path: str,
    signed_in: bool,
    expected: int,
) -> None:
    headers = _bearer(issuer.token(**ANA)) if signed_in else {}

    response = await client.post(path, headers=headers)

    assert response.status_code == expected


async def test_listing_needs_a_token(client: httpx.AsyncClient) -> None:
    assert (await client.get("/me/notifications")).status_code == 401
