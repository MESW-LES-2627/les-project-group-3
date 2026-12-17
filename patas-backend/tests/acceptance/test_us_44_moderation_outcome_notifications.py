"""US-44 (#173): be told the outcome of moderation.

Every test goes through the HTTP endpoints against the real PostgreSQL database,
recording live notices and outgoing emails. Ana owns Rex, Bruno asks to adopt Rex,
Carla is another user, and Dina is the platform administrator.
"""

from uuid import UUID

import httpx
from adoption_endpoint import ANA, BRUNO, CARLA, S, _bearer, _request, _save, _seed_rex
from live import RecordingPublisher
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker
from token_issuer import TokenIssuer

from patas_backend.models.user import User, UserRepository
from patas_backend.services.email import InMemoryEmailSender

DINA = {
    "sub": "44444444-4444-4444-4444-444444444444",
    "name": "Dina",
    "email": "dina@example.com",
}


def _headers(issuer: TokenIssuer, claims: dict[str, str]) -> dict[str, str]:
    return _bearer(issuer.token(**claims))


async def _make_dina_admin(engine: AsyncEngine) -> None:
    async with async_sessionmaker(engine).begin() as session:
        await UserRepository(session).ensure_exists(
            User.provision(id=UUID(DINA["sub"]), name=DINA["name"], email=DINA["email"])
        )
        await session.execute(
            text("UPDATE patas.users SET is_platform_admin = TRUE WHERE id = :id"),
            {"id": UUID(DINA["sub"])},
        )


async def _notifications(
    client: httpx.AsyncClient, issuer: TokenIssuer, claims: dict[str, str]
) -> list[dict[str, object]]:
    response = await client.get("/me/notifications", headers=_headers(issuer, claims))
    assert response.status_code == 200
    body = response.json()
    return body["notifications"]


async def test_dismissing_a_report_notifies_the_reporter_and_not_the_owner(
    client: httpx.AsyncClient,
    engine: AsyncEngine,
    issuer: TokenIssuer,
    live: RecordingPublisher,
) -> None:
    await _make_dina_admin(engine)
    rex = await _seed_rex(engine)

    # Carla reports Rex's listing
    created = await client.post(
        "/reports",
        headers=_headers(issuer, CARLA),
        json={"reported_animal_id": str(rex.id), "reason": "Looks suspicious"},
    )
    assert created.status_code == 201
    report_id = created.json()["id"]

    # Dina dismisses the report
    dismissed = await client.post(
        f"/admin/reports/listings/{report_id}/dismiss",
        headers=_headers(issuer, DINA),
    )
    assert dismissed.status_code == 204

    # Carla receives a report_dismissed notification
    carlas = await _notifications(client, issuer, CARLA)
    assert len(carlas) == 1
    assert carlas[0]["kind"] == "report_dismissed"
    assert carlas[0]["report_id"] == report_id
    assert carlas[0]["report_target"] == "listing"
    assert carlas[0]["animal_name"] == "Rex"
    assert carlas[0]["other_name"] is None
    assert carlas[0]["other_username"] is None

    # Ana (the listing owner) is not notified
    assert await _notifications(client, issuer, ANA) == []

    # Live notice went to Carla only
    notices = live.named(CARLA["sub"], "notification.created")
    assert len(notices) == 1
    assert notices[0]["kind"] == "report_dismissed"
    assert live.named(ANA["sub"], "notification.created") == []


async def test_removing_a_listing_notifies_reporter_and_owner_anonymously(
    client: httpx.AsyncClient,
    engine: AsyncEngine,
    issuer: TokenIssuer,
    live: RecordingPublisher,
) -> None:
    await _make_dina_admin(engine)
    rex = await _seed_rex(engine)

    created = await client.post(
        "/reports",
        headers=_headers(issuer, CARLA),
        json={"reported_animal_id": str(rex.id), "reason": "Commercial breeder"},
    )
    assert created.status_code == 201
    report_id = created.json()["id"]

    removed = await client.post(
        f"/admin/reports/listings/{report_id}/remove",
        headers=_headers(issuer, DINA),
        json={"reason": "Commercial breeding is not allowed"},
    )
    assert removed.status_code == 200

    # Carla (reporter) gets report_resolved
    carlas = await _notifications(client, issuer, CARLA)
    assert len(carlas) == 1
    assert carlas[0]["kind"] == "report_resolved"
    assert carlas[0]["report_id"] == report_id
    assert carlas[0]["report_target"] == "listing"
    assert carlas[0]["animal_name"] == "Rex"

    # Ana (listing owner) gets listing_removed, with NO reporter identity
    anas = await _notifications(client, issuer, ANA)
    assert len(anas) == 1
    assert anas[0]["kind"] == "listing_removed"
    assert anas[0]["animal_id"] == str(rex.id)
    assert anas[0]["animal_name"] == "Rex"
    assert anas[0]["other_name"] is None
    assert anas[0]["other_username"] is None
    assert "Carla" not in str(anas[0])

    # Ana can still view her removed listing and the admin's reason
    detail = await client.get(f"/me/animals/{rex.id}", headers=_headers(issuer, ANA))
    assert detail.status_code == 200
    assert detail.json()["is_removed_by_admin"] is True
    assert detail.json()["admin_removal_reason"] == "Commercial breeding is not allowed"

    # Live notice to Ana never leaks Carla
    ana_notices = live.named(ANA["sub"], "notification.created")
    assert len(ana_notices) == 1
    assert ana_notices[0]["kind"] == "listing_removed"
    assert ana_notices[0]["other_name"] is None
    assert "Carla" not in str(ana_notices[0])


async def test_removing_a_request_notifies_reporter_and_creator_with_reason(
    client: httpx.AsyncClient,
    engine: AsyncEngine,
    issuer: TokenIssuer,
) -> None:
    await _make_dina_admin(engine)
    rex = await _seed_rex(engine)
    application = _request(rex, BRUNO)
    await _save(engine, application)
    application_id = str(application.id)

    # Ana (owner) reports Bruno's request
    created = await client.post(
        "/reports",
        headers=_headers(issuer, ANA),
        json={"reported_request_id": application_id, "reason": "Abusive message"},
    )
    assert created.status_code == 201
    report_id = created.json()["id"]

    removed = await client.post(
        f"/admin/reports/requests/{report_id}/remove",
        headers=_headers(issuer, DINA),
        json={"reason": "Harassment in adoption note"},
    )
    assert removed.status_code == 200

    # Ana (reporter) gets report_resolved, NOT request_removed
    anas = await _notifications(client, issuer, ANA)
    ana_kinds = [n["kind"] for n in anas]
    assert "report_resolved" in ana_kinds
    assert "request_removed" not in ana_kinds

    # Bruno (creator of the reported request) gets request_removed, anonymously
    brunos = await _notifications(client, issuer, BRUNO)
    assert len(brunos) == 1
    assert brunos[0]["kind"] == "request_removed"
    assert brunos[0]["application_id"] == application_id
    assert brunos[0]["animal_name"] == "Rex"
    assert brunos[0]["other_name"] is None
    assert brunos[0]["other_username"] is None
    assert "Ana" not in str(brunos[0])

    # Bruno can still see his blocked request and the admin's reason in both endpoints
    sent = await client.get("/me/applications", headers=_headers(issuer, BRUNO))
    assert sent.status_code == 200
    assert sent.json()[0]["id"] == application_id
    assert sent.json()[0]["is_removed_by_admin"] is True
    assert sent.json()[0]["admin_removal_reason"] == "Harassment in adoption note"

    single = await client.get(
        f"/applications/{application_id}", headers=_headers(issuer, BRUNO)
    )
    assert single.status_code == 200
    assert single.json()["request"]["is_removed_by_admin"] is True
    assert (
        single.json()["request"]["admin_removal_reason"]
        == "Harassment in adoption note"
    )


async def test_suspending_a_reported_user_notifies_reporter_and_emails_anonymously(
    client: httpx.AsyncClient,
    engine: AsyncEngine,
    issuer: TokenIssuer,
    email_sender: InMemoryEmailSender,
) -> None:
    await _make_dina_admin(engine)
    rex = await _seed_rex(engine)

    # Carla reports Ana's listing
    created = await client.post(
        "/reports",
        headers=_headers(issuer, CARLA),
        json={
            "reported_animal_id": str(rex.id),
            "reason": "Repeated policy violations",
        },
    )
    assert created.status_code == 201
    report_id = created.json()["id"]

    # Dina suspends Ana
    suspended = await client.post(
        f"/admin/users/{ANA['sub']}/suspend",
        headers=_headers(issuer, DINA),
    )
    assert suspended.status_code == 200

    # Carla (reporter) receives report_resolved
    carlas = await _notifications(client, issuer, CARLA)
    assert len(carlas) == 1
    assert carlas[0]["kind"] == "report_resolved"
    assert carlas[0]["report_id"] == report_id
    assert carlas[0]["animal_name"] == "Rex"

    # Ana receives the suspension email, which never reveals Carla
    ana_emails = [m for m in email_sender.sent if m.to == ANA["email"]]
    assert len(ana_emails) == 1
    assert "suspended" in ana_emails[0].subject.lower()
    assert "Carla" not in ana_emails[0].text
    assert "Carla" not in ana_emails[0].html
    assert CARLA["email"] not in ana_emails[0].text


async def test_dismissing_request_and_message_reports_notifies_reporter(
    client: httpx.AsyncClient,
    engine: AsyncEngine,
    issuer: TokenIssuer,
) -> None:
    await _make_dina_admin(engine)
    rex = await _seed_rex(engine)
    application = _request(rex, BRUNO, status=S.ACCEPTED)
    await _save(engine, application)
    application_id = str(application.id)

    req_report = await client.post(
        "/reports",
        headers=_headers(issuer, ANA),
        json={"reported_request_id": application_id, "reason": "Odd request"},
    )
    assert req_report.status_code == 201
    msg_report = await client.post(
        "/reports",
        headers=_headers(issuer, BRUNO),
        json={"reported_conversation_id": application_id, "reason": "Odd chat"},
    )
    assert msg_report.status_code == 201

    assert (
        await client.post(
            f"/admin/reports/requests/{req_report.json()['id']}/dismiss",
            headers=_headers(issuer, DINA),
        )
    ).status_code == 204
    assert (
        await client.post(
            f"/admin/reports/messages/{msg_report.json()['id']}/dismiss",
            headers=_headers(issuer, DINA),
        )
    ).status_code == 204

    anas = await _notifications(client, issuer, ANA)
    assert len(anas) == 1
    assert anas[0]["kind"] == "report_dismissed"
    assert anas[0]["report_target"] == "request"

    brunos = await _notifications(client, issuer, BRUNO)
    assert len(brunos) == 1
    assert brunos[0]["kind"] == "report_dismissed"
    assert brunos[0]["report_target"] == "conversation"


async def test_removing_conversation_report_notifies_owner_anonymously(
    client: httpx.AsyncClient,
    engine: AsyncEngine,
    issuer: TokenIssuer,
) -> None:
    await _make_dina_admin(engine)
    rex = await _seed_rex(engine, "reserve")
    application = _request(rex, BRUNO, status=S.ACCEPTED)
    await _save(engine, application)
    application_id = str(application.id)

    # Bruno reports the conversation
    created = await client.post(
        "/reports",
        headers=_headers(issuer, BRUNO),
        json={"reported_conversation_id": application_id, "reason": "Scam attempt"},
    )
    assert created.status_code == 201

    removed = await client.post(
        f"/admin/reports/messages/{created.json()['id']}/remove",
        headers=_headers(issuer, DINA),
        json={"reason": "Requested illegal payment"},
    )
    assert removed.status_code == 200

    # Bruno (reporter) gets report_resolved, NOT request_removed
    brunos = await _notifications(client, issuer, BRUNO)
    assert [n["kind"] for n in brunos] == ["report_resolved"]
    assert brunos[0]["report_target"] == "conversation"

    # Ana (owner, the reported participant) gets request_removed anonymously
    anas = await _notifications(client, issuer, ANA)
    assert [n["kind"] for n in anas] == ["request_removed"]
    assert anas[0]["other_name"] is None
    assert "Bruno" not in str(anas[0])

    # Ana sees the removal reason in /me/received-applications
    received = await client.get(
        "/me/received-applications", headers=_headers(issuer, ANA)
    )
    assert received.status_code == 200
    assert received.json()[0]["is_removed_by_admin"] is True
    assert received.json()[0]["admin_removal_reason"] == "Requested illegal payment"
