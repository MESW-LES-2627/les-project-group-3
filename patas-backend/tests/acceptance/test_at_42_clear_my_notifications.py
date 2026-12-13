"""AT-42 (#185): clear my notifications without opening them (US-42, #159).

One test per acceptance criterion, through the endpoints to the real database. The
requests, answers and messages that cause the notifications go through their own
endpoints. Ana owns Rex, Bruno asks for him, and Carla is someone else.
"""

from datetime import UTC, datetime, timedelta
from uuid import UUID

import httpx
from adoption_endpoint import ANA, BRUNO, CARLA, _bearer, _seed_rex
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker
from test_at_36_notifications_about_my_requests import (
    _act,
    _bruno_requests_rex,
    _inbox,
    _of_kind,
    _say,
)
from token_issuer import TokenIssuer

from patas_backend.models.notification import (
    Notification,
    NotificationKind,
    NotificationRepository,
)


async def _post(
    client: httpx.AsyncClient, issuer: TokenIssuer, who: dict[str, str], path: str
) -> httpx.Response:
    return await client.post(path, headers=_bearer(issuer.token(**who)))


async def _delete(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    notification_id: str,
) -> httpx.Response:
    return await client.delete(
        f"/me/notifications/{notification_id}", headers=_bearer(issuer.token(**who))
    )


async def _accepted_chat(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> UUID:
    """Bruno's request for Rex, accepted, with one message from Bruno to Ana."""
    request = await _bruno_requests_rex(client, issuer, engine)
    assert (await _act(client, issuer, ANA, request, "accept")).status_code == 200
    await _say(client, issuer, BRUNO, request, "Hello Ana")
    return request


async def test_at_42_mark_one_read_without_leaving_the_list(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    await _accepted_chat(client, issuer, engine)
    inbox = await _inbox(client, issuer, ANA)
    (received,) = _of_kind(inbox, "request_received")

    marked = await _post(
        client, issuer, ANA, f"/me/notifications/{received['id']}/read"
    )

    assert marked.status_code == 200
    after = await _inbox(client, issuer, ANA)
    assert after["unread_count"] == inbox["unread_count"] - 1
    # Still in the list, now read
    (still,) = _of_kind(after, "request_received")
    assert still["read_at"] is not None


async def test_at_42_mark_all_read_brings_the_count_to_zero(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted_chat(client, issuer, engine)
    # More than the list shows: the ones beyond it are read too
    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    start = datetime(2026, 1, 1, tzinfo=UTC)
    async with session_factory.begin() as session:
        notifications = NotificationRepository(session)
        for minutes in range(35):
            await notifications.add(
                Notification.about(
                    NotificationKind.REQUEST_RECEIVED,
                    recipient_id=UUID(ANA["sub"]),
                    application_id=request,
                    at=start + timedelta(minutes=minutes),
                )
            )
    # Bruno's own unread one must stay unread
    bruno_before = (await _inbox(client, issuer, BRUNO))["unread_count"]
    assert bruno_before == 1

    marked = await _post(client, issuer, ANA, "/me/notifications/read")

    assert marked.status_code == 200
    assert marked.json() == {"unread_count": 0}
    after = await _inbox(client, issuer, ANA)
    assert after["unread_count"] == 0
    assert all(n["read_at"] is not None for n in after["notifications"])
    assert (await _inbox(client, issuer, BRUNO))["unread_count"] == bruno_before


async def test_at_42_mark_all_read_keeps_the_first_read_time(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    await _accepted_chat(client, issuer, engine)
    (received,) = _of_kind(await _inbox(client, issuer, ANA), "request_received")
    first = await _post(client, issuer, ANA, f"/me/notifications/{received['id']}/read")
    read_at = first.json()["read_at"]

    await _post(client, issuer, ANA, "/me/notifications/read")

    (still,) = _of_kind(await _inbox(client, issuer, ANA), "request_received")
    assert still["read_at"] == read_at


async def test_at_42_a_deleted_notification_does_not_come_back(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted_chat(client, issuer, engine)
    inbox = await _inbox(client, issuer, ANA)
    (message,) = _of_kind(inbox, "message_posted")

    deleted = await _delete(client, issuer, ANA, message["id"])

    assert deleted.status_code == 204
    after = await _inbox(client, issuer, ANA)
    assert _of_kind(after, "message_posted") == []
    assert after["unread_count"] == inbox["unread_count"] - 1
    assert (await _delete(client, issuer, ANA, message["id"])).status_code == 404
    # A later message is a new notification, not the deleted one back
    await _say(client, issuer, BRUNO, request, "Are you there?")
    (new,) = _of_kind(await _inbox(client, issuer, ANA), "message_posted")
    assert new["id"] != message["id"]
    assert new["read_at"] is None


async def test_at_42_opening_a_conversation_reads_its_message_notification(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted_chat(client, issuer, engine)
    inbox = await _inbox(client, issuer, ANA)

    opened = await _post(
        client, issuer, ANA, f"/applications/{request}/notifications/read"
    )

    assert opened.status_code == 200
    assert opened.json() == {"unread_count": inbox["unread_count"] - 1}
    after = await _inbox(client, issuer, ANA)
    (message,) = _of_kind(after, "message_posted")
    assert message["read_at"] is not None
    # Only the message notification: the request one is still unread
    (received,) = _of_kind(after, "request_received")
    assert received["read_at"] is None


async def test_at_42_nobody_marks_or_deletes_another_person_s_notifications(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    request = await _accepted_chat(client, issuer, engine)
    inbox = await _inbox(client, issuer, ANA)
    (message,) = _of_kind(inbox, "message_posted")

    # Carla cannot mark or delete one of Ana's
    marked = await _post(
        client, issuer, CARLA, f"/me/notifications/{message['id']}/read"
    )
    assert marked.status_code == 404
    assert (await _delete(client, issuer, CARLA, message["id"])).status_code == 404
    # Marking all of hers, or a conversation she is not part of, touches only hers
    all_hers = await _post(client, issuer, CARLA, "/me/notifications/read")
    assert all_hers.json() == {"unread_count": 0}
    not_hers = await _post(
        client, issuer, CARLA, f"/applications/{request}/notifications/read"
    )
    assert not_hers.status_code == 200
    assert not_hers.json() == {"unread_count": 0}

    assert await _inbox(client, issuer, ANA) == inbox


async def test_at_42_the_new_endpoints_need_a_token(
    client: httpx.AsyncClient, engine: AsyncEngine
) -> None:
    rex = await _seed_rex(engine)
    assert (await client.post("/me/notifications/read")).status_code == 401
    assert (await client.delete(f"/me/notifications/{rex.id}")).status_code == 401
    path = f"/applications/{rex.id}/notifications/read"
    assert (await client.post(path)).status_code == 401
