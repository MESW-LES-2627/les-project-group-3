"""AT-44: an owner asks the adopter for photos or a meeting with one tap (US-23, #115).

Every test goes through the endpoints to the real database. Ably is stood in for by
the recording publisher (`live`): what it records is what each person's browser
would receive without reloading. Ana owns Rex, Bruno's request is the one Ana
accepts, and Carla is someone else.
"""

from uuid import UUID

import httpx
import pytest
from adoption_endpoint import ANA, BRUNO, CARLA, S, _bearer, _request, _save, _seed_rex
from live import RecordingPublisher
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import TokenIssuer


def _quick_requests(application_id: UUID) -> str:
    return f"/applications/{application_id}/quick-requests"


def _messages(application_id: UUID) -> str:
    return f"/applications/{application_id}/messages"


async def _send_quick_request(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    application_id: UUID,
    kind: str,
) -> httpx.Response:
    return await client.post(
        _quick_requests(application_id),
        json={"kind": kind},
        headers=_bearer(issuer.token(**who)),
    )


async def _read(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    who: dict[str, str],
    application_id: UUID,
) -> httpx.Response:
    return await client.get(
        _messages(application_id), headers=_bearer(issuer.token(**who))
    )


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


async def _ana_accepts_bruno(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> UUID:
    rex = await _seed_rex(engine)
    request = _request(rex, BRUNO)
    await _save(engine, request)
    await _act(client, issuer, ANA, request.id, "accept")
    return request.id


@pytest.mark.parametrize(
    ("kind", "expected_body"),
    [
        ("home_photos", "Could you share some photos of your home?"),
        ("other_pets_photos", "Could you share some photos of your other pets?"),
        ("meeting", "Would you like to arrange a meeting?"),
    ],
)
async def test_at_44_owner_sends_one_tap_request_and_adopter_receives_it(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    live: RecordingPublisher,
    kind: str,
    expected_body: str,
) -> None:
    # Given Ana accepted Bruno's request for Rex
    request = await _ana_accepts_bruno(client, issuer, engine)

    # When Ana sends a one-tap quick request
    sent = await _send_quick_request(client, issuer, ANA, request, kind)

    # Then the canonical message is saved and both sides see it and get notified live
    assert sent.status_code == 201, sent.text
    message = sent.json()
    assert message["kind"] == "text"
    assert message["body"] == expected_body
    assert message["file"] is None
    assert message["sender_id"] == ANA["sub"]

    (data,) = live.named(BRUNO["sub"], "message.posted")
    assert data["application_id"] == str(request)
    assert data["message_id"] == message["id"]
    assert data["sender_id"] == ANA["sub"]
    assert data["animal_name"] == "Rex"
    assert expected_body not in str(data)
    assert len(live.named(ANA["sub"], "message.posted")) == 1
    assert live.for_user(CARLA["sub"]) == []

    for who in (ANA, BRUNO):
        conversation = await _read(client, issuer, who, request)
        assert conversation.status_code == 200
        assert [m["body"] for m in conversation.json()] == [expected_body]


async def test_at_44_adopter_cannot_send_quick_request(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    live: RecordingPublisher,
) -> None:
    # Given Ana accepted Bruno's request for Rex
    request = await _ana_accepts_bruno(client, issuer, engine)

    # When Bruno tries to send a quick request directly
    refused = await _send_quick_request(client, issuer, BRUNO, request, "home_photos")

    # Then it is forbidden, nothing is saved, and nothing is announced
    assert refused.status_code == 403
    assert live.named(ANA["sub"], "message.posted") == []
    assert live.named(BRUNO["sub"], "message.posted") == []
    assert (await _read(client, issuer, ANA, request)).json() == []


async def test_at_44_outsider_cannot_send_quick_request(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    live: RecordingPublisher,
) -> None:
    # Given Ana accepted Bruno's request for Rex
    request = await _ana_accepts_bruno(client, issuer, engine)

    # When Carla (neither side) tries to send a quick request
    refused = await _send_quick_request(client, issuer, CARLA, request, "meeting")

    # Then the request looks nonexistent to her, and nothing is saved or announced
    assert refused.status_code == 404
    assert live.for_user(CARLA["sub"]) == []
    assert live.named(BRUNO["sub"], "message.posted") == []
    assert (await _read(client, issuer, ANA, request)).json() == []


async def test_at_44_open_request_rejects_quick_request(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    live: RecordingPublisher,
) -> None:
    # Given Bruno's request is still open (not yet accepted)
    rex = await _seed_rex(engine)
    request = _request(rex, BRUNO, S.OPEN)
    await _save(engine, request)

    # When Ana, Bruno, or Carla tries to send a quick request
    ana_resp = await _send_quick_request(client, issuer, ANA, request.id, "home_photos")
    bruno_resp = await _send_quick_request(
        client, issuer, BRUNO, request.id, "home_photos"
    )
    carla_resp = await _send_quick_request(
        client, issuer, CARLA, request.id, "home_photos"
    )

    # Then the owner gets 409 conversation_closed, the adopter 403, and Carla 404
    assert ana_resp.status_code == 409
    assert ana_resp.json()["detail"]["code"] == "conversation_closed"
    assert bruno_resp.status_code == 403
    assert carla_resp.status_code == 404
    assert live.sent == []


@pytest.mark.parametrize(
    "ending",
    [
        [(ANA, "decline")],
        [(BRUNO, "withdraw")],
        [(ANA, "confirm-handover"), (BRUNO, "confirm-handover")],
    ],
)
async def test_at_44_ended_request_rejects_quick_request(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    live: RecordingPublisher,
    ending: list[tuple[dict[str, str], str]],
) -> None:
    # Given an accepted request that has since ended
    request = await _ana_accepts_bruno(client, issuer, engine)
    for who, action in ending:
        await _act(client, issuer, who, request, action)
    sent_before = len(live.named(BRUNO["sub"], "message.posted"))

    # When Ana tries to send a quick request
    refused = await _send_quick_request(
        client, issuer, ANA, request, "other_pets_photos"
    )

    # Then it is refused as closed and no message is saved or announced
    assert refused.status_code == 409
    assert refused.json()["detail"]["code"] == "conversation_closed"
    assert len(live.named(BRUNO["sub"], "message.posted")) == sent_before
    assert (await _read(client, issuer, ANA, request)).json() == []


async def test_at_44_unknown_quick_request_kind_is_rejected(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    live: RecordingPublisher,
) -> None:
    request = await _ana_accepts_bruno(client, issuer, engine)

    refused = await _send_quick_request(client, issuer, ANA, request, "bank_details")

    assert refused.status_code == 422
    assert live.named(BRUNO["sub"], "message.posted") == []
    assert (await _read(client, issuer, ANA, request)).json() == []
