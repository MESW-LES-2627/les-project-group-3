"""AT-41 (#183, covers US-47 #182): an administrator dismisses or removes
reported requests and conversations.

Every test goes through the endpoints to the real database. Ana owns Rex,
Bruno applies for him, Carla (or Ana/Bruno) reports, and Dina is the admin.
"""

from datetime import UTC, datetime
from uuid import UUID

import httpx
from adoption_endpoint import (
    ANA,
    BRUNO,
    CARLA,
    S,
    _bearer,
    _request,
    _save,
    _seed_rex,
    _status,
)
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker
from token_issuer import TokenIssuer

from patas_backend.models.animal import AdoptionStatus
from patas_backend.models.user import User, UserRepository

DINA = {
    "sub": "44444444-4444-4444-4444-444444444444",
    "name": "Dina",
    "email": "dina@example.com",
}
REQUESTS = "/admin/reports/requests"
MESSAGES = "/admin/reports/messages"


async def _make_dina_admin(engine: AsyncEngine) -> None:
    async with async_sessionmaker(engine).begin() as session:
        await UserRepository(session).ensure_exists(
            User.provision(id=UUID(DINA["sub"]), name=DINA["name"], email=DINA["email"])
        )
        await session.execute(
            text("UPDATE patas.users SET is_platform_admin = TRUE WHERE id = :id"),
            {"id": UUID(DINA["sub"])},
        )


async def _report_status(engine: AsyncEngine, report_id: str) -> str:
    async with engine.connect() as connection:
        return await connection.scalar(
            text("SELECT status::text FROM patas.reports WHERE id = :id"),
            {"id": UUID(report_id)},
        )


async def _animal_status(engine: AsyncEngine, animal_id: UUID) -> AdoptionStatus:
    async with engine.connect() as connection:
        value = await connection.scalar(
            text("SELECT adoption_status::text FROM patas.animals WHERE id = :id"),
            {"id": animal_id},
        )
        return AdoptionStatus(value)


async def _setup_request_and_conversation_reports(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    *,
    accepted: bool = False,
) -> tuple[UUID, UUID, str, str]:
    rex = await _seed_rex(engine)
    await _make_dina_admin(engine)
    application = _request(rex, BRUNO)
    if accepted:
        application.accept(UUID(ANA["sub"]), "Welcome!", at=datetime.now(UTC))
        rex.reserve()
    await _save(engine, application)
    if accepted:
        async with async_sessionmaker(engine).begin() as session:
            await session.execute(
                text(
                    "UPDATE patas.animals SET adoption_status = 'reserved' "
                    "WHERE id = :id"
                ),
                {"id": rex.id},
            )

    ana_headers = _bearer(issuer.token(**ANA))
    req_resp = await client.post(
        "/reports",
        json={"reason": "Suspicious note", "reported_request_id": str(application.id)},
        headers=ana_headers,
    )
    assert req_resp.status_code == 201, req_resp.text
    req_report_id = req_resp.json()["id"]

    msg_report_id = ""
    if accepted:
        bruno_headers = _bearer(issuer.token(**BRUNO))
        msg_resp = await client.post(
            "/reports",
            json={
                "reason": "Abusive chat",
                "reported_conversation_id": str(application.id),
            },
            headers=bruno_headers,
        )
        assert msg_resp.status_code == 201, msg_resp.text
        msg_report_id = msg_resp.json()["id"]

    return rex.id, application.id, req_report_id, msg_report_id


async def test_at_41_dismissing_request_report_allows_rereport_and_empties_queue(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    _, application_id, req_report_id, _ = await _setup_request_and_conversation_reports(
        client, issuer, engine
    )
    dina = _bearer(issuer.token(**DINA))

    dismiss = await client.post(f"{REQUESTS}/{req_report_id}/dismiss", headers=dina)

    assert dismiss.status_code == 204
    assert await _report_status(engine, req_report_id) == "dismissed"
    assert (await client.get(REQUESTS, headers=dina)).json() == []

    # Repeated dismiss is rejected cleanly
    assert (
        await client.post(f"{REQUESTS}/{req_report_id}/dismiss", headers=dina)
    ).status_code == 404

    # Reporter can report the request again
    rereport = await client.post(
        "/reports",
        json={"reason": "Repeated issue", "reported_request_id": str(application_id)},
        headers=_bearer(issuer.token(**ANA)),
    )
    assert rereport.status_code == 201


async def test_at_41_dismissing_conversation_report_allows_rereport_and_rejects_repeat(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    _, application_id, _, msg_report_id = await _setup_request_and_conversation_reports(
        client, issuer, engine, accepted=True
    )
    dina = _bearer(issuer.token(**DINA))

    dismiss = await client.post(f"{MESSAGES}/{msg_report_id}/dismiss", headers=dina)

    assert dismiss.status_code == 204
    assert await _report_status(engine, msg_report_id) == "dismissed"
    assert (await client.get(MESSAGES, headers=dina)).json() == []
    assert (
        await client.post(f"{MESSAGES}/{msg_report_id}/dismiss", headers=dina)
    ).status_code == 404

    rereport = await client.post(
        "/reports",
        json={
            "reason": "Still abusive",
            "reported_conversation_id": str(application_id),
        },
        headers=_bearer(issuer.token(**BRUNO)),
    )
    assert rereport.status_code == 201


async def test_at_41_removing_accepted_request_from_message_report_releases_animal(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    (
        animal_id,
        application_id,
        req_report_id,
        msg_report_id,
    ) = await _setup_request_and_conversation_reports(
        client, issuer, engine, accepted=True
    )
    dina = _bearer(issuer.token(**DINA))

    # Blank reason is rejected
    blank = await client.post(
        f"{MESSAGES}/{msg_report_id}/remove",
        json={"reason": "   "},
        headers=dina,
    )
    assert blank.status_code == 422

    # Removing the request resolves both request & conversation reports and releases Rex
    remove = await client.post(
        f"{MESSAGES}/{msg_report_id}/remove",
        json={"reason": "Harassment in conversation"},
        headers=dina,
    )
    assert remove.status_code == 200, remove.text
    body = remove.json()
    assert body["application_id"] == str(application_id)
    assert body["is_removed_by_admin"] is True
    assert body["admin_removal_reason"] == "Harassment in conversation"
    assert body["status"] == "closed"

    assert await _report_status(engine, msg_report_id) == "resolved"
    assert await _report_status(engine, req_report_id) == "resolved"
    assert await _animal_status(engine, animal_id) is AdoptionStatus.AVAILABLE
    assert (await client.get(MESSAGES, headers=dina)).json() == []
    assert (await client.get(REQUESTS, headers=dina)).json() == []

    # Already-removed requests and their conversations cannot be reported again.
    ana = _bearer(issuer.token(**ANA))
    bruno = _bearer(issuer.token(**BRUNO))
    assert (
        await client.post(
            "/reports",
            json={
                "reason": "Report removed request",
                "reported_request_id": str(application_id),
            },
            headers=ana,
        )
    ).status_code == 404
    assert (
        await client.post(
            "/reports",
            json={
                "reason": "Report removed conversation",
                "reported_conversation_id": str(application_id),
            },
            headers=bruno,
        )
    ).status_code == 404
    assert (await client.get(MESSAGES, headers=dina)).json() == []
    assert (await client.get(REQUESTS, headers=dina)).json() == []


async def test_at_41_removing_open_request_from_request_report_closes_it(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    _, application_id, req_report_id, _ = await _setup_request_and_conversation_reports(
        client, issuer, engine, accepted=False
    )
    dina = _bearer(issuer.token(**DINA))

    remove = await client.post(
        f"{REQUESTS}/{req_report_id}/remove",
        json={"reason": "Spam application"},
        headers=dina,
    )
    assert remove.status_code == 200, remove.text
    assert remove.json()["status"] == "closed"
    assert await _report_status(engine, req_report_id) == "resolved"
    assert await _status(engine, type("A", (), {"id": application_id})()) is S.CLOSED
    assert (
        await client.post(
            f"{REQUESTS}/{req_report_id}/remove",
            json={"reason": "Again"},
            headers=dina,
        )
    ).status_code == 404


async def test_at_41_non_admins_cannot_dismiss_or_remove_and_no_manual_resolve(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    _, _, req_report_id, msg_report_id = await _setup_request_and_conversation_reports(
        client, issuer, engine, accepted=True
    )
    carla = _bearer(issuer.token(**CARLA))
    dina = _bearer(issuer.token(**DINA))

    for method_path in (
        f"{REQUESTS}/{req_report_id}/dismiss",
        f"{MESSAGES}/{msg_report_id}/dismiss",
    ):
        assert (await client.post(method_path, headers=carla)).status_code == 403

    for method_path in (
        f"{REQUESTS}/{req_report_id}/remove",
        f"{MESSAGES}/{msg_report_id}/remove",
    ):
        assert (
            await client.post(method_path, json={"reason": "Nope"}, headers=carla)
        ).status_code == 403

    # No manual resolve endpoint exists
    assert (
        await client.post(f"{REQUESTS}/{req_report_id}/resolve", headers=dina)
    ).status_code == 404
    assert (
        await client.post(f"{MESSAGES}/{msg_report_id}/resolve", headers=dina)
    ).status_code == 404
