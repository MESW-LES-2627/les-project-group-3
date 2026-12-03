"""Reporting endpoint contracts (ADR 0036)."""

from uuid import UUID

import httpx
import pytest
from adoption_endpoint import (
    ANA,
    BRUNO,
    CARLA,
    S,
    _bearer,
    _request,
    _save,
    _seed_rex,
)
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import TokenIssuer

from patas_backend.models.report import Report
from patas_backend.routers.reports import ReportResponse

UNKNOWN = UUID(int=1)


def test_unpersisted_report_cannot_be_serialized() -> None:
    report = Report.file(
        reporter_id=UUID(CARLA["sub"]),
        reason="Unsafe",
        reported_animal_id=UNKNOWN,
    )

    with pytest.raises(ValueError, match="creation time"):
        ReportResponse.from_report(report)


async def test_reporting_requires_authentication_and_exactly_one_target(
    client: httpx.AsyncClient, issuer: TokenIssuer
) -> None:
    unauthenticated = await client.post(
        "/reports",
        json={"reason": "Unsafe", "reported_animal_id": str(UNKNOWN)},
    )
    assert unauthenticated.status_code == 401
    unauthenticated_active_targets = await client.get("/me/reports/active")
    assert unauthenticated_active_targets.status_code == 401

    authenticated = _bearer(issuer.token(**CARLA))
    for body in (
        {"reason": "Unsafe"},
        {
            "reason": "Unsafe",
            "reported_animal_id": str(UNKNOWN),
            "reported_request_id": str(UNKNOWN),
        },
        {
            "reason": "   ",
            "reported_animal_id": str(UNKNOWN),
        },
    ):
        response = await client.post("/reports", json=body, headers=authenticated)
        assert response.status_code == 422


async def test_reports_animals_and_active_duplicate_is_conflict(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
) -> None:
    rex = await _seed_rex(engine)
    body = {"reason": "Unsafe care", "reported_animal_id": str(rex.id)}
    headers = _bearer(issuer.token(**CARLA))

    response = await client.post("/reports", json=body, headers=headers)

    assert response.status_code == 201
    report = response.json()
    assert report["reason"] == "Unsafe care"
    assert report["reported_animal_id"] == str(rex.id)
    assert report["reported_request_id"] is None
    assert report["reported_conversation_id"] is None
    assert report["status"] == "pending"

    active_targets = await client.get("/me/reports/active", headers=headers)
    assert active_targets.status_code == 200
    assert active_targets.json() == [{"type": "animal", "id": str(rex.id)}]

    other_user_targets = await client.get(
        "/me/reports/active",
        headers=_bearer(issuer.token(**BRUNO)),
    )
    assert other_user_targets.status_code == 200
    assert other_user_targets.json() == []

    duplicate = await client.post("/reports", json=body, headers=headers)
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"]["code"] == "active_report_exists"

    async with engine.begin() as connection:
        await connection.execute(
            text(
                "UPDATE patas.reports SET status = 'resolved' "
                "WHERE reporter_id = :reporter AND reported_animal_id = :animal"
            ),
            {"reporter": UUID(CARLA["sub"]), "animal": rex.id},
        )
    resolved_targets = await client.get("/me/reports/active", headers=headers)
    assert resolved_targets.status_code == 200
    assert resolved_targets.json() == []

    async with engine.connect() as connection:
        stored = await connection.scalar(
            text("SELECT count(*) FROM patas.reports WHERE reporter_id = :reporter"),
            {"reporter": UUID(CARLA["sub"])},
        )
    assert stored == 1


async def test_requests_and_chats_are_reportable_only_by_participants(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
) -> None:
    rex = await _seed_rex(engine)
    request = _request(rex, BRUNO, S.ACCEPTED)
    open_request = _request(rex, CARLA, S.OPEN)
    await _save(engine, request, open_request)
    owner = _bearer(issuer.token(**ANA))

    request_report = await client.post(
        "/reports",
        json={"reason": "Request issue", "reported_request_id": str(request.id)},
        headers=owner,
    )
    chat_report = await client.post(
        "/reports",
        json={
            "reason": "Conversation issue",
            "reported_conversation_id": str(request.id),
        },
        headers=owner,
    )
    stranger_report = await client.post(
        "/reports",
        json={"reason": "Request issue", "reported_request_id": str(request.id)},
        headers=_bearer(issuer.token(**CARLA)),
    )

    assert request_report.status_code == 201
    assert chat_report.status_code == 201
    assert stranger_report.status_code == 404
    unopened_chat = await client.post(
        "/reports",
        json={
            "reason": "No chat yet",
            "reported_conversation_id": str(open_request.id),
        },
        headers=owner,
    )
    assert unopened_chat.status_code == 404

    duplicate_request = await client.post(
        "/reports",
        json={"reason": "Still a problem", "reported_request_id": str(request.id)},
        headers=owner,
    )
    assert duplicate_request.status_code == 409
