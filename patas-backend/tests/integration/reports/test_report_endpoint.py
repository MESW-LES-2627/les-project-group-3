"""Reporting endpoint contracts (ADR 0036)."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

import httpx
import pytest
from adoption_endpoint import (
    ANA,
    BRUNO,
    CARLA,
    NOW,
    S,
    _bearer,
    _request,
    _save,
    _seed_rex,
    _status,
)
from file_store import MemoryFileStore
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker
from token_issuer import TokenIssuer

from patas_backend.models.animal import Animal, AnimalRepository, Species
from patas_backend.models.report import Report
from patas_backend.routers.reports import ReportResponse

UNKNOWN = UUID(int=1)


async def _insert_report(
    engine: AsyncEngine,
    *,
    report_id: UUID,
    reporter_id: UUID,
    reason: str,
    created_at: datetime,
    report_status: str,
    reported_animal_id: UUID | None = None,
    reported_request_id: UUID | None = None,
    reported_conversation_id: UUID | None = None,
) -> None:
    async with engine.begin() as connection:
        await connection.execute(
            text(
                """
                INSERT INTO patas.reports (
                    id, reporter_id, reason, reported_animal_id,
                    reported_request_id, reported_conversation_id, status, created_at
                )
                VALUES (
                    :id, :reporter_id, :reason, :reported_animal_id,
                    :reported_request_id, :reported_conversation_id,
                    CAST(:status AS patas.report_status), :created_at
                )
                """
            ),
            {
                "id": report_id,
                "reporter_id": reporter_id,
                "reason": reason,
                "reported_animal_id": reported_animal_id,
                "reported_request_id": reported_request_id,
                "reported_conversation_id": reported_conversation_id,
                "status": report_status,
                "created_at": created_at,
            },
        )


async def _insert_message(
    engine: AsyncEngine,
    *,
    message_id: UUID,
    application_id: UUID,
    sender_id: UUID,
    kind: str,
    body: str | None,
    sent_at: datetime,
    file_key: str | None = None,
    file_name: str | None = None,
    file_size: int | None = None,
    content_type: str | None = None,
) -> None:
    async with engine.begin() as connection:
        await connection.execute(
            text(
                """
                INSERT INTO patas.messages (
                    id, application_id, sender_id, kind, body, sent_at,
                    file_key, file_name, file_size, content_type
                )
                VALUES (
                    :id, :application_id, :sender_id, :kind, :body, :sent_at,
                    :file_key, :file_name, :file_size, :content_type
                )
                """
            ),
            {
                "id": message_id,
                "application_id": application_id,
                "sender_id": sender_id,
                "kind": kind,
                "body": body,
                "sent_at": sent_at,
                "file_key": file_key,
                "file_name": file_name,
                "file_size": file_size,
                "content_type": content_type,
            },
        )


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


async def test_admin_report_endpoints_require_platform_admin(
    client: httpx.AsyncClient, issuer: TokenIssuer
) -> None:
    report_id = UUID(int=99)
    paths = (
        "/admin/reports/listings",
        f"/admin/reports/listings/{report_id}",
        "/admin/reports/requests",
        f"/admin/reports/requests/{report_id}",
    )

    for path in paths:
        response = await client.get(path)
        assert response.status_code == 401

    non_admin = _bearer(issuer.token(**ANA, role="admin", is_platform_admin=True))
    for path in paths:
        response = await client.get(path, headers=non_admin)
        assert response.status_code == 403


async def test_admin_listing_reports_are_pending_ordered_and_include_details(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
) -> None:
    rex = await _seed_rex(engine)
    milo = Animal.publish(
        owner_id=UUID(ANA["sub"]),
        name="Milo",
        species=Species.DOG,
        special_care_notes="Medication at noon",
        photo_urls=["https://images.example/milo.jpg"],
    )
    async with async_sessionmaker(engine).begin() as session:
        await AnimalRepository(session).add(milo)

    timestamp = datetime(2026, 11, 1, tzinfo=UTC)
    earlier = datetime(2026, 10, 1, tzinfo=UTC)
    await _insert_report(
        engine,
        report_id=UUID(int=1),
        reporter_id=UUID(BRUNO["sub"]),
        reason="First report",
        created_at=timestamp,
        report_status="pending",
        reported_animal_id=milo.id,
    )
    await _insert_report(
        engine,
        report_id=UUID(int=2),
        reporter_id=UUID(CARLA["sub"]),
        reason="Second report",
        created_at=timestamp,
        report_status="pending",
        reported_animal_id=milo.id,
    )
    await _insert_report(
        engine,
        report_id=UUID(int=3),
        reporter_id=UUID(ANA["sub"]),
        reason="Review only",
        created_at=earlier,
        report_status="under_review",
        reported_animal_id=milo.id,
    )
    await _insert_report(
        engine,
        report_id=UUID(int=4),
        reporter_id=UUID(CARLA["sub"]),
        reason="Resolved",
        created_at=earlier,
        report_status="resolved",
        reported_animal_id=rex.id,
    )
    await _insert_report(
        engine,
        report_id=UUID(int=5),
        reporter_id=UUID(ANA["sub"]),
        reason="Empty optional fields",
        created_at=datetime(2026, 11, 2, tzinfo=UTC),
        report_status="pending",
        reported_animal_id=rex.id,
    )

    async with engine.begin() as connection:
        await connection.execute(
            text("UPDATE patas.users SET is_platform_admin = TRUE WHERE id = :id"),
            {"id": UUID(ANA["sub"])},
        )
    headers = _bearer(issuer.token(**ANA))

    listed = await client.get("/admin/reports/listings", headers=headers)
    assert listed.status_code == 200
    reports = listed.json()
    assert [report["id"] for report in reports] == [
        str(UUID(int=1)),
        str(UUID(int=2)),
        str(UUID(int=5)),
    ]
    assert reports[0]["reporter"] == {
        "id": BRUNO["sub"],
        "display_name": "Bruno",
        "username": "bruno",
    }
    assert reports[0]["animal_id"] == str(milo.id)
    assert reports[0]["animal_name"] == "Milo"
    assert "email" not in listed.text

    detail = await client.get(f"/admin/reports/listings/{UUID(int=1)}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["special_care_notes"] == "Medication at noon"
    assert detail.json()["other_details"] is None
    assert detail.json()["photo_urls"] == ["https://images.example/milo.jpg"]

    empty_detail = await client.get(
        f"/admin/reports/listings/{UUID(int=5)}", headers=headers
    )
    assert empty_detail.status_code == 200
    assert empty_detail.json()["special_care_notes"] is None
    assert empty_detail.json()["other_details"] is None
    assert empty_detail.json()["photo_urls"] == []

    for report_id in (UUID(int=3), UUID(int=4)):
        filtered_detail = await client.get(
            f"/admin/reports/listings/{report_id}", headers=headers
        )
        assert filtered_detail.status_code == 404


async def test_admin_removal_hides_listing_resolves_reports_and_closes_open_requests(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
) -> None:
    rex = await _seed_rex(engine)
    open_request = _request(rex, BRUNO)
    await _save(engine, open_request)
    pending_report_id = UUID(int=60)
    under_review_report_id = UUID(int=61)
    timestamp = datetime(2026, 12, 1, tzinfo=UTC)
    await _insert_report(
        engine,
        report_id=pending_report_id,
        reporter_id=UUID(BRUNO["sub"]),
        reason="Unsafe listing",
        created_at=timestamp,
        report_status="pending",
        reported_animal_id=rex.id,
    )
    await _insert_report(
        engine,
        report_id=under_review_report_id,
        reporter_id=UUID(CARLA["sub"]),
        reason="Duplicate concern",
        created_at=timestamp,
        report_status="under_review",
        reported_animal_id=rex.id,
    )

    async with engine.begin() as connection:
        await connection.execute(
            text("UPDATE patas.users SET is_platform_admin = TRUE WHERE id = :id"),
            {"id": UUID(ANA["sub"])},
        )

    regular_user_response = await client.post(
        f"/admin/reports/listings/{pending_report_id}/remove",
        json={"reason": "Policy violation"},
        headers=_bearer(issuer.token(**BRUNO)),
    )
    assert regular_user_response.status_code == 403

    response = await client.post(
        f"/admin/reports/listings/{pending_report_id}/remove",
        json={"reason": "  Repeated policy violations  "},
        headers=_bearer(issuer.token(**ANA)),
    )
    assert response.status_code == 200
    assert response.json() == {
        "animal_id": str(rex.id),
        "is_removed_by_admin": True,
        "admin_removal_reason": "Repeated policy violations",
    }

    assert (await client.get("/animals")).json() == []
    assert (await client.get(f"/animals/{rex.id}")).status_code == 404
    owned = await client.get(
        f"/me/animals/{rex.id}", headers=_bearer(issuer.token(**ANA))
    )
    assert owned.status_code == 200
    assert owned.json()["is_removed_by_admin"] is True
    assert owned.json()["admin_removal_reason"] == "Repeated policy violations"
    republish = await client.post(
        f"/animals/{rex.id}/republish", headers=_bearer(issuer.token(**ANA))
    )
    assert republish.status_code == 409
    assert (await client.get(f"/animals/{rex.id}")).status_code == 404
    assert await _status(engine, open_request) is S.CLOSED

    async with engine.connect() as connection:
        statuses = await connection.execute(
            text(
                """
                SELECT id, status FROM patas.reports
                WHERE reported_animal_id = :animal_id
                """
            ),
            {"animal_id": rex.id},
        )
    assert dict(statuses.all()) == {
        pending_report_id: "resolved",
        under_review_report_id: "resolved",
    }

    queued_reports = await client.get(
        "/admin/reports/listings", headers=_bearer(issuer.token(**ANA))
    )
    assert queued_reports.json() == []
    cannot_report_again = await client.post(
        "/reports",
        json={"reason": "Another concern", "reported_animal_id": str(rex.id)},
        headers=_bearer(issuer.token(**CARLA)),
    )
    assert cannot_report_again.status_code == 404


async def test_admin_dismissal_keeps_the_listing_and_takes_the_report_off_the_queue(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
) -> None:
    rex = await _seed_rex(engine)
    report_id = UUID(int=70)
    await _insert_report(
        engine,
        report_id=report_id,
        reporter_id=UUID(CARLA["sub"]),
        reason="Looks suspicious",
        created_at=datetime(2026, 12, 1, tzinfo=UTC),
        report_status="pending",
        reported_animal_id=rex.id,
    )
    async with engine.begin() as connection:
        await connection.execute(
            text("UPDATE patas.users SET is_platform_admin = TRUE WHERE id = :id"),
            {"id": UUID(ANA["sub"])},
        )
    dismiss_path = f"/admin/reports/listings/{report_id}/dismiss"

    assert (await client.post(dismiss_path)).status_code == 401
    regular_user = await client.post(
        dismiss_path, headers=_bearer(issuer.token(**BRUNO))
    )
    assert regular_user.status_code == 403

    response = await client.post(dismiss_path, headers=_bearer(issuer.token(**ANA)))
    assert response.status_code == 204

    async with engine.connect() as connection:
        report_status = await connection.scalar(
            text("SELECT status::text FROM patas.reports WHERE id = :id"),
            {"id": report_id},
        )
    assert report_status == "dismissed"
    queued = await client.get(
        "/admin/reports/listings", headers=_bearer(issuer.token(**ANA))
    )
    assert queued.json() == []
    assert (await client.get(f"/animals/{rex.id}")).status_code == 200

    again = await client.post(dismiss_path, headers=_bearer(issuer.token(**ANA)))
    assert again.status_code == 404
    reported_again = await client.post(
        "/reports",
        json={"reason": "Still suspicious", "reported_animal_id": str(rex.id)},
        headers=_bearer(issuer.token(**CARLA)),
    )
    assert reported_again.status_code == 201


async def test_admin_cannot_dismiss_a_request_report_through_the_listing_route(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
) -> None:
    rex = await _seed_rex(engine)
    request = _request(rex, BRUNO)
    await _save(engine, request)
    report_id = UUID(int=71)
    await _insert_report(
        engine,
        report_id=report_id,
        reporter_id=UUID(BRUNO["sub"]),
        reason="Rude note",
        created_at=datetime(2026, 12, 1, tzinfo=UTC),
        report_status="pending",
        reported_request_id=request.id,
    )
    async with engine.begin() as connection:
        await connection.execute(
            text("UPDATE patas.users SET is_platform_admin = TRUE WHERE id = :id"),
            {"id": UUID(ANA["sub"])},
        )

    response = await client.post(
        f"/admin/reports/listings/{report_id}/dismiss",
        headers=_bearer(issuer.token(**ANA)),
    )

    assert response.status_code == 404
    async with engine.connect() as connection:
        report_status = await connection.scalar(
            text("SELECT status::text FROM patas.reports WHERE id = :id"),
            {"id": report_id},
        )
    assert report_status == "pending"


async def test_admin_request_reports_exclude_conversation_reports(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
) -> None:
    rex = await _seed_rex(engine)
    request = _request(
        rex,
        BRUNO,
        S.ACCEPTED,
        owner_note="Call first",
    )
    another_request = _request(
        rex,
        CARLA,
        S.OPEN,
    )
    await _save(engine, request, another_request)
    first_time = datetime(2026, 11, 1, tzinfo=UTC)
    await _insert_report(
        engine,
        report_id=UUID(int=10),
        reporter_id=UUID(ANA["sub"]),
        reason="Request concern",
        created_at=first_time,
        report_status="pending",
        reported_request_id=request.id,
    )
    await _insert_report(
        engine,
        report_id=UUID(int=11),
        reporter_id=UUID(BRUNO["sub"]),
        reason="Applicant concern",
        created_at=first_time,
        report_status="pending",
        reported_request_id=request.id,
    )
    await _insert_report(
        engine,
        report_id=UUID(int=12),
        reporter_id=UUID(ANA["sub"]),
        reason="Conversation concern",
        created_at=first_time,
        report_status="pending",
        reported_conversation_id=request.id,
    )
    await _insert_report(
        engine,
        report_id=UUID(int=13),
        reporter_id=UUID(ANA["sub"]),
        reason="Review only",
        created_at=datetime(2026, 10, 1, tzinfo=UTC),
        report_status="under_review",
        reported_request_id=another_request.id,
    )
    await _insert_report(
        engine,
        report_id=UUID(int=14),
        reporter_id=UUID(CARLA["sub"]),
        reason="Resolved",
        created_at=datetime(2026, 10, 2, tzinfo=UTC),
        report_status="resolved",
        reported_request_id=another_request.id,
    )

    async with engine.begin() as connection:
        await connection.execute(
            text("UPDATE patas.users SET is_platform_admin = TRUE WHERE id = :id"),
            {"id": UUID(ANA["sub"])},
        )
    headers = _bearer(issuer.token(**ANA))

    listed = await client.get("/admin/reports/requests", headers=headers)
    assert listed.status_code == 200
    reports = listed.json()
    assert [report["id"] for report in reports] == [
        str(UUID(int=10)),
        str(UUID(int=11)),
    ]
    assert [report["reason"] for report in reports] == [
        "Request concern",
        "Applicant concern",
    ]
    assert "email" not in listed.text

    detail = await client.get(
        f"/admin/reports/requests/{UUID(int=10)}", headers=headers
    )
    assert detail.status_code == 200
    assert detail.json()["applicant_note"] == "Hello"
    assert detail.json()["owner_note"] == "Call first"
    assert detail.json()["animal_name"] == "Rex"
    assert detail.json()["application_status"] == S.ACCEPTED.value
    assert "applicant_profile" not in detail.json()

    conversation_as_request = await client.get(
        f"/admin/reports/requests/{UUID(int=12)}", headers=headers
    )
    assert conversation_as_request.status_code == 404
    for report_id in (UUID(int=13), UUID(int=14)):
        filtered_detail = await client.get(
            f"/admin/reports/requests/{report_id}", headers=headers
        )
        assert filtered_detail.status_code == 404


async def test_admin_message_report_endpoints_require_platform_admin(
    client: httpx.AsyncClient, issuer: TokenIssuer
) -> None:
    report_id = UUID(int=50)
    message_id = UUID(int=51)
    paths = (
        "/admin/reports/messages",
        f"/admin/reports/messages/{report_id}",
        f"/admin/reports/messages/{report_id}/files/{message_id}",
    )

    for path in paths:
        response = await client.get(path)
        assert response.status_code == 401

    non_admin = _bearer(issuer.token(**ANA, role="admin", is_platform_admin=True))
    for path in paths:
        response = await client.get(path, headers=non_admin)
        assert response.status_code == 403


async def test_admin_message_report_includes_ended_history_and_serves_files(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    files: MemoryFileStore,
) -> None:
    rex = await _seed_rex(engine)
    ended = _request(
        rex,
        BRUNO,
        S.ADOPTED,
        owner_confirmed_at=NOW,
        applicant_confirmed_at=NOW,
    )
    another_ended = _request(
        rex,
        CARLA,
        S.ADOPTED,
        owner_confirmed_at=NOW,
        applicant_confirmed_at=NOW,
    )
    await _save(engine, ended, another_ended)

    report_id = UUID(int=40)
    await _insert_report(
        engine,
        report_id=report_id,
        reporter_id=UUID(ANA["sub"]),
        reason="Conversation report",
        created_at=NOW,
        report_status="pending",
        reported_conversation_id=ended.id,
    )
    await _insert_report(
        engine,
        report_id=UUID(int=41),
        reporter_id=UUID(ANA["sub"]),
        reason="Under review",
        created_at=NOW,
        report_status="under_review",
        reported_conversation_id=another_ended.id,
    )
    await _insert_report(
        engine,
        report_id=UUID(int=42),
        reporter_id=UUID(CARLA["sub"]),
        reason="Resolved",
        created_at=NOW,
        report_status="resolved",
        reported_conversation_id=another_ended.id,
    )

    photo_id = UUID(int=30)
    text_id = UUID(int=31)
    document_id = UUID(int=32)
    other_application_message_id = UUID(int=33)
    photo_key = f"conversations/{ended.id}/photo.jpg"
    document_key = f"conversations/{ended.id}/record.pdf"
    other_key = f"conversations/{another_ended.id}/other.pdf"
    photo_bytes = b"photo bytes"
    document_bytes = b"%PDF-1.7 document"
    other_bytes = b"%PDF-1.7 other"
    await _insert_message(
        engine,
        message_id=photo_id,
        application_id=ended.id,
        sender_id=UUID(BRUNO["sub"]),
        kind="photo",
        body=None,
        sent_at=NOW,
        file_key=photo_key,
        file_name="garden.jpg",
        file_size=len(photo_bytes),
        content_type="image/jpeg",
    )
    await _insert_message(
        engine,
        message_id=text_id,
        application_id=ended.id,
        sender_id=UUID(ANA["sub"]),
        kind="text",
        body="Earlier conversation text",
        sent_at=NOW,
    )
    await _insert_message(
        engine,
        message_id=document_id,
        application_id=ended.id,
        sender_id=UUID(BRUNO["sub"]),
        kind="document",
        body=None,
        sent_at=NOW + timedelta(seconds=1),
        file_key=document_key,
        file_name="record.pdf",
        file_size=len(document_bytes),
        content_type="application/pdf",
    )
    await _insert_message(
        engine,
        message_id=other_application_message_id,
        application_id=another_ended.id,
        sender_id=UUID(CARLA["sub"]),
        kind="document",
        body=None,
        sent_at=NOW,
        file_key=other_key,
        file_name="other.pdf",
        file_size=len(other_bytes),
        content_type="application/pdf",
    )
    files.objects[photo_key] = (photo_bytes, "image/jpeg")
    files.objects[document_key] = (document_bytes, "application/pdf")
    files.objects[other_key] = (other_bytes, "application/pdf")

    async with engine.begin() as connection:
        await connection.execute(
            text("UPDATE patas.users SET is_platform_admin = TRUE WHERE id = :id"),
            {"id": UUID(ANA["sub"])},
        )
    headers = _bearer(issuer.token(**ANA))

    listed = await client.get("/admin/reports/messages", headers=headers)
    assert listed.status_code == 200
    assert [report["id"] for report in listed.json()] == [str(report_id)]
    assert listed.json()[0]["animal_name"] == "Rex"
    assert "body" not in listed.json()[0]

    detail = await client.get(f"/admin/reports/messages/{report_id}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["reporter"]["display_name"] == "Ana"
    assert detail.json()["animal_name"] == "Rex"
    messages = detail.json()["messages"]
    assert [message["id"] for message in messages] == [
        str(photo_id),
        str(text_id),
        str(document_id),
    ]
    assert messages[0]["kind"] == "photo"
    assert messages[0]["file_name"] == "garden.jpg"
    assert messages[0]["file_size"] == len(photo_bytes)
    assert messages[0]["content_type"] == "image/jpeg"
    assert messages[0]["sender"]["display_name"] == "Bruno"
    assert messages[0]["attachment_url"] == (
        f"/admin/reports/messages/{report_id}/files/{photo_id}"
    )
    assert messages[1]["body"] == "Earlier conversation text"
    assert messages[1]["attachment_url"] is None
    assert messages[2]["kind"] == "document"
    assert messages[2]["file_name"] == "record.pdf"
    assert messages[2]["attachment_url"] == (
        f"/admin/reports/messages/{report_id}/files/{document_id}"
    )
    assert "file_key" not in detail.text
    assert photo_key not in detail.text
    assert document_key not in detail.text
    assert "email" not in detail.text

    attachment = await client.get(
        f"/admin/reports/messages/{report_id}/files/{photo_id}", headers=headers
    )
    assert attachment.status_code == 200
    assert attachment.content == photo_bytes
    assert attachment.headers["cache-control"] == "private, no-store"
    assert attachment.headers["x-content-type-options"] == "nosniff"
    assert attachment.headers["content-disposition"] == (
        "inline; filename=\"garden.jpg\"; filename*=UTF-8''garden.jpg"
    )

    mismatched_message = await client.get(
        f"/admin/reports/messages/{report_id}/files/{other_application_message_id}",
        headers=headers,
    )
    assert mismatched_message.status_code == 404
    for filtered_report_id in (UUID(int=41), UUID(int=42)):
        filtered_detail = await client.get(
            f"/admin/reports/messages/{filtered_report_id}", headers=headers
        )
        assert filtered_detail.status_code == 404

    participant_file = await client.get(
        f"/applications/{ended.id}/files/{photo_id}",
        headers=_bearer(issuer.token(**BRUNO)),
    )
    assert participant_file.status_code == 200
    assert participant_file.content == photo_bytes
    non_participant_file = await client.get(
        f"/applications/{ended.id}/files/{photo_id}",
        headers=_bearer(issuer.token(**CARLA)),
    )
    assert non_participant_file.status_code == 404


async def test_admin_user_report_counts_require_platform_admin(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
) -> None:
    await _seed_rex(engine)

    unauthenticated = await client.get(f"/admin/users/{BRUNO['sub']}/report-counts")
    assert unauthenticated.status_code == 401

    non_admin = await client.get(
        f"/admin/users/{BRUNO['sub']}/report-counts",
        headers=_bearer(issuer.token(**CARLA)),
    )
    assert non_admin.status_code == 403

    async with engine.begin() as connection:
        await connection.execute(
            text("UPDATE patas.users SET is_platform_admin = TRUE WHERE id = :id"),
            {"id": UUID(ANA["sub"])},
        )
    admin_headers = _bearer(issuer.token(**ANA))

    unknown = await client.get(
        f"/admin/users/{UNKNOWN}/report-counts", headers=admin_headers
    )
    assert unknown.status_code == 404

    zero_counts = await client.get(
        f"/admin/users/{BRUNO['sub']}/report-counts", headers=admin_headers
    )
    assert zero_counts.status_code == 200
    assert zero_counts.json() == {
        "user_id": BRUNO["sub"],
        "total": 0,
        "pending": 0,
        "resolved": 0,
        "dismissed": 0,
    }


async def test_admin_user_report_counts_across_targets_and_details(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
) -> None:
    await _seed_rex(engine)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    carla_animal = Animal.publish(
        owner_id=UUID(CARLA["sub"]),
        name="Luna",
        species=Species.DOG,
    )
    bruno_first_animal = Animal.publish(
        owner_id=UUID(BRUNO["sub"]),
        name="Buddy",
        species=Species.DOG,
    )
    bruno_second_animal = Animal.publish(
        owner_id=UUID(BRUNO["sub"]),
        name="Max",
        species=Species.DOG,
    )
    async with session_factory.begin() as session:
        animals = AnimalRepository(session)
        await animals.add(carla_animal)
        await animals.add(bruno_first_animal)
        await animals.add(bruno_second_animal)

    # Bruno is the applicant on Carla's animal; Carla reports Bruno's request.
    request_app = _request(carla_animal, BRUNO, status=S.OPEN)
    # Carla is the applicant on Bruno's animal; Carla reports the conversation.
    conversation_app = _request(
        bruno_second_animal, CARLA, status=S.ACCEPTED, accepted_at=NOW
    )
    await _save(engine, request_app)
    await _save(engine, conversation_app)

    listing_report_id = UUID(int=101)
    request_report_id = UUID(int=102)
    conversation_report_id = UUID(int=103)

    # Reports against Bruno: 1 pending listing, 1 under_review listing,
    # 1 pending request, 1 resolved request, 1 dismissed chat, 1 pending chat.
    await _insert_report(
        engine,
        report_id=listing_report_id,
        reporter_id=UUID(CARLA["sub"]),
        reason="Listing issue",
        created_at=NOW,
        report_status="pending",
        reported_animal_id=bruno_first_animal.id,
    )
    await _insert_report(
        engine,
        report_id=UUID(int=104),
        reporter_id=UUID(ANA["sub"]),
        reason="Under review listing",
        created_at=NOW,
        report_status="under_review",
        reported_animal_id=bruno_second_animal.id,
    )
    await _insert_report(
        engine,
        report_id=request_report_id,
        reporter_id=UUID(CARLA["sub"]),
        reason="Request issue",
        created_at=NOW,
        report_status="pending",
        reported_request_id=request_app.id,
    )
    await _insert_report(
        engine,
        report_id=UUID(int=105),
        reporter_id=UUID(CARLA["sub"]),
        reason="Old resolved request",
        created_at=NOW - timedelta(days=1),
        report_status="resolved",
        reported_request_id=request_app.id,
    )
    await _insert_report(
        engine,
        report_id=conversation_report_id,
        reporter_id=UUID(CARLA["sub"]),
        reason="Conversation issue",
        created_at=NOW,
        report_status="pending",
        reported_conversation_id=conversation_app.id,
    )
    await _insert_report(
        engine,
        report_id=UUID(int=106),
        reporter_id=UUID(CARLA["sub"]),
        reason="Old dismissed chat",
        created_at=NOW - timedelta(days=2),
        report_status="dismissed",
        reported_conversation_id=conversation_app.id,
    )

    # Reports that must NOT count against Bruno:
    # 1) Bruno reporting Carla's listing
    await _insert_report(
        engine,
        report_id=UUID(int=107),
        reporter_id=UUID(BRUNO["sub"]),
        reason="Bruno reported Carla",
        created_at=NOW,
        report_status="pending",
        reported_animal_id=carla_animal.id,
    )

    async with engine.begin() as connection:
        await connection.execute(
            text("UPDATE patas.users SET is_platform_admin = TRUE WHERE id = :id"),
            {"id": UUID(ANA["sub"])},
        )
    admin_headers = _bearer(issuer.token(**ANA))

    counts = await client.get(
        f"/admin/users/{BRUNO['sub']}/report-counts", headers=admin_headers
    )
    assert counts.status_code == 200
    assert counts.json() == {
        "user_id": BRUNO["sub"],
        "total": 6,
        "pending": 4,
        "resolved": 1,
        "dismissed": 1,
    }

    expected_bruno = {
        "id": BRUNO["sub"],
        "display_name": "Bruno",
        "username": "bruno",
    }
    listing_detail = await client.get(
        f"/admin/reports/listings/{listing_report_id}", headers=admin_headers
    )
    assert listing_detail.status_code == 200
    assert listing_detail.json()["reported_user"] == expected_bruno

    request_detail = await client.get(
        f"/admin/reports/requests/{request_report_id}", headers=admin_headers
    )
    assert request_detail.status_code == 200
    assert request_detail.json()["reported_user"] == expected_bruno

    message_detail = await client.get(
        f"/admin/reports/messages/{conversation_report_id}", headers=admin_headers
    )
    assert message_detail.status_code == 200
    assert message_detail.json()["reported_user"] == expected_bruno
