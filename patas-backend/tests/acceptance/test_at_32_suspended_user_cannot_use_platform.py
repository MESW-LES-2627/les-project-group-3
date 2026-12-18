"""AT-32 (#138, covers US-36 #128): a suspended user cannot use the platform.

Every test goes through the HTTP endpoints against the real PostgreSQL database.
Ana and Carla are regular users, Bruno is the reported user who gets suspended,
and Dina is the platform administrator.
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

from patas_backend.models.animal import (
    AdoptionStatus,
    Animal,
    AnimalRepository,
    Species,
)
from patas_backend.models.user import User, UserRepository
from patas_backend.services.email import InMemoryEmailSender

DINA = {
    "sub": "44444444-4444-4444-4444-444444444444",
    "name": "Dina",
    "email": "dina@example.com",
}


async def _make_dina_admin(engine: AsyncEngine) -> None:
    async with async_sessionmaker(engine).begin() as session:
        await UserRepository(session).ensure_exists(
            User.provision(id=UUID(DINA["sub"]), name=DINA["name"], email=DINA["email"])
        )
        await session.execute(
            text("UPDATE patas.users SET is_platform_admin = TRUE WHERE id = :id"),
            {"id": UUID(DINA["sub"])},
        )


async def _seed_user(engine: AsyncEngine, claims: dict[str, str]) -> User:
    async with async_sessionmaker(engine).begin() as session:
        return await UserRepository(session).ensure_exists(
            User.provision(
                id=UUID(claims["sub"]), name=claims["name"], email=claims["email"]
            )
        )


async def _seed_bruno_animal(engine: AsyncEngine, name: str = "Bolt") -> Animal:
    bruno = await _seed_user(engine, BRUNO)
    animal = Animal.publish(
        owner_id=bruno.id,
        name=name,
        species=Species.DOG,
        owner_name=bruno.name,
        owner_username=bruno.username,
    )
    async with async_sessionmaker(engine).begin() as session:
        await AnimalRepository(session).add(animal)
    return animal


async def _report_status(engine: AsyncEngine, report_id: str) -> str:
    async with engine.connect() as connection:
        return await connection.scalar(
            text("SELECT status::text FROM patas.reports WHERE id = :id"),
            {"id": UUID(report_id)},
        )


async def test_at_32_suspending_bruno_blocks_account_hides_animals_and_closes_requests(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    email_sender: InMemoryEmailSender,
) -> None:
    # Seed Ana's animal (Rex), Bruno's animal (Bolt), and Dina (admin).
    rex = await _seed_rex(engine)
    bolt = await _seed_bruno_animal(engine, "Bolt")
    await _seed_user(engine, CARLA)
    await _make_dina_admin(engine)

    # Bruno has:
    # 1. An open request he sent for Ana's Rex.
    # 2. A previously accepted request with Carla on another of Ana's animals?
    #    Let's give Bruno an open request from Carla on Bolt, and a declined historical
    #    request Bruno sent to Ana's second animal (or Carla's animal) so we verify
    #    both open-request closure and historical-request visibility.
    bruno_open_to_ana = _request(rex, BRUNO)
    await _save(engine, bruno_open_to_ana)

    carla_open_to_bruno = _request(bolt, CARLA)
    await _save(engine, carla_open_to_bruno)

    # Also seed a historical declined request from Bruno on another animal of Ana's
    # to confirm previous requests stay visible to other participants.
    luna = Animal.publish(
        owner_id=UUID(ANA["sub"]),
        name="Luna",
        species=Species.CAT,
        owner_name=ANA["name"],
        owner_username="ana",
    )
    async with async_sessionmaker(engine).begin() as session:
        await AnimalRepository(session).add(luna)
    bruno_declined_to_ana = _request(luna, BRUNO)
    bruno_declined_to_ana.decline(UUID(ANA["sub"]), "Not a match")
    await _save(engine, bruno_declined_to_ana)

    # Issue Bruno's JWT BEFORE suspension (must be rejected afterwards).
    bruno_headers = _bearer(issuer.token(**BRUNO))
    ana_headers = _bearer(issuer.token(**ANA))
    carla_headers = _bearer(issuer.token(**CARLA))
    dina_headers = _bearer(issuer.token(**DINA))

    # Sanity check: Bruno can currently use his JWT and Bolt is in the catalog.
    assert (await client.get("/me", headers=bruno_headers)).status_code == 200
    catalog_before = await client.get("/animals")
    assert any(a["id"] == str(bolt.id) for a in catalog_before.json())

    # Ana reports Bruno's listing (Bolt) and Bruno's open request on Rex.
    listing_report = await client.post(
        "/reports",
        json={"reason": "Abusive listing", "reported_animal_id": str(bolt.id)},
        headers=ana_headers,
    )
    assert listing_report.status_code == 201, listing_report.text
    listing_report_id = listing_report.json()["id"]

    request_report = await client.post(
        "/reports",
        json={
            "reason": "Harassment in note",
            "reported_request_id": str(bruno_open_to_ana.id),
        },
        headers=ana_headers,
    )
    assert request_report.status_code == 201, request_report.text
    request_report_id = request_report.json()["id"]

    # Dina suspends Bruno from the admin endpoint.
    suspend_resp = await client.post(
        f"/admin/users/{BRUNO['sub']}/suspend",
        headers=dina_headers,
    )
    assert suspend_resp.status_code == 200, suspend_resp.text
    assert suspend_resp.json() == {
        "user_id": BRUNO["sub"],
        "is_suspended": True,
    }

    # 1. Bruno's existing JWT is rejected on authenticated endpoints.
    assert (await client.get("/me", headers=bruno_headers)).status_code == 403
    assert (await client.get("/me/animals", headers=bruno_headers)).status_code == 403
    assert (
        await client.get("/me/applications", headers=bruno_headers)
    ).status_code == 403

    # 2. Bruno's animal (Bolt) no longer shows in the catalog or public detail,
    #    cannot be requested or reported, and is NOT deleted from the database.
    catalog_after = await client.get("/animals")
    assert all(a["id"] != str(bolt.id) for a in catalog_after.json())
    assert (await client.get(f"/animals/{bolt.id}")).status_code == 404
    assert (
        await client.post(
            f"/animals/{bolt.id}/applications",
            json={"note": "Can I adopt Bolt?"},
            headers=ana_headers,
        )
    ).status_code == 409
    assert (
        await client.post(
            "/reports",
            json={
                "reason": "Reporting hidden animal",
                "reported_animal_id": str(bolt.id),
            },
            headers=carla_headers,
        )
    ).status_code == 404

    async with engine.connect() as connection:
        still_in_db = await connection.scalar(
            text("SELECT COUNT(*) FROM patas.animals WHERE id = :id"),
            {"id": bolt.id},
        )
    assert still_in_db == 1

    # 3. Bruno's open requests (both sent and received) are closed;
    #    his declined request stays declined.
    assert await _status(engine, bruno_open_to_ana) == S.CLOSED
    assert await _status(engine, carla_open_to_bruno) == S.CLOSED
    assert await _status(engine, bruno_declined_to_ana) == S.DECLINED

    # 4. Bruno's previous requests are still shown to the other participants.
    ana_received = await client.get("/me/received-applications", headers=ana_headers)
    assert ana_received.status_code == 200
    ana_received_ids = {item["id"] for item in ana_received.json()}
    assert str(bruno_open_to_ana.id) in ana_received_ids
    assert str(bruno_declined_to_ana.id) in ana_received_ids

    carla_sent = await client.get("/me/applications", headers=carla_headers)
    assert carla_sent.status_code == 200
    carla_sent_ids = {item["id"] for item in carla_sent.json()}
    assert str(carla_open_to_bruno.id) in carla_sent_ids

    # 5. Pending reports against Bruno are resolved and leave the pending queue.
    assert await _report_status(engine, listing_report_id) == "resolved"
    assert await _report_status(engine, request_report_id) == "resolved"
    assert (
        await client.get("/admin/reports/listings", headers=dina_headers)
    ).json() == []
    assert (
        await client.get("/admin/reports/requests", headers=dina_headers)
    ).json() == []

    # 6. Bruno receives an email informing him that his account was suspended.
    bruno_emails = email_sender.sent_to(BRUNO["email"])
    assert len(bruno_emails) == 1
    assert bruno_emails[0].subject == "Your Patas account has been suspended"
    assert "suspended" in bruno_emails[0].text.lower()
    assert bruno_emails[0].html is not None
    assert "suspended" in bruno_emails[0].html.lower()


async def test_at_32_non_admin_cannot_suspend_anyone(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    email_sender: InMemoryEmailSender,
) -> None:
    await _seed_user(engine, ANA)
    await _seed_user(engine, BRUNO)

    ana_headers = _bearer(issuer.token(**ANA))
    resp = await client.post(
        f"/admin/users/{BRUNO['sub']}/suspend",
        headers=ana_headers,
    )
    assert resp.status_code == 403
    assert email_sender.sent_to(BRUNO["email"]) == ()

    # Bruno can still use his account.
    bruno_headers = _bearer(issuer.token(**BRUNO))
    assert (await client.get("/me", headers=bruno_headers)).status_code == 200


async def test_at_32_admin_cannot_suspend_platform_admin_or_suspend_twice(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    email_sender: InMemoryEmailSender,
) -> None:
    await _seed_user(engine, BRUNO)
    await _make_dina_admin(engine)
    dina_headers = _bearer(issuer.token(**DINA))

    # Cannot suspend a platform admin (self).
    self_resp = await client.post(
        f"/admin/users/{DINA['sub']}/suspend",
        headers=dina_headers,
    )
    assert self_resp.status_code == 409
    assert email_sender.sent_to(DINA["email"]) == ()

    # First suspension of Bruno succeeds and sends one email; second returns 409
    # without sending another email.
    first = await client.post(
        f"/admin/users/{BRUNO['sub']}/suspend",
        headers=dina_headers,
    )
    assert first.status_code == 200
    assert len(email_sender.sent_to(BRUNO["email"])) == 1

    second = await client.post(
        f"/admin/users/{BRUNO['sub']}/suspend",
        headers=dina_headers,
    )
    assert second.status_code == 409
    assert len(email_sender.sent_to(BRUNO["email"])) == 1

    # Suspending an unknown user returns 404.
    unknown = await client.post(
        "/admin/users/99999999-9999-4999-8999-999999999999/suspend",
        headers=dina_headers,
    )
    assert unknown.status_code == 404


async def test_at_32_suspending_applicant_closes_accepted_request_and_releases_animal(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_rex(engine)
    await _make_dina_admin(engine)

    # Ana accepts Bruno's request, reserving Rex.
    accepted_app = _request(rex, BRUNO)
    accepted_app.accept(UUID(ANA["sub"]), "Welcome!", at=datetime.now(UTC))
    await _save(engine, accepted_app)
    async with async_sessionmaker(engine).begin() as session:
        rex.reserve()
        await AnimalRepository(session).update(rex)

    dina_headers = _bearer(issuer.token(**DINA))
    ana_headers = _bearer(issuer.token(**ANA))

    resp = await client.post(
        f"/admin/users/{BRUNO['sub']}/suspend",
        headers=dina_headers,
    )
    assert resp.status_code == 200

    # The accepted request is closed, Ana's animal is released back to available,
    # and the historical request remains visible to Ana.
    assert await _status(engine, accepted_app) == S.CLOSED
    async with async_sessionmaker(engine)() as session:
        refreshed_rex = await AnimalRepository(session).get_by_id(rex.id)
    assert refreshed_rex is not None
    assert refreshed_rex.adoption_status is AdoptionStatus.AVAILABLE

    ana_received = await client.get("/me/received-applications", headers=ana_headers)
    assert ana_received.status_code == 200
    matched = [
        item for item in ana_received.json() if item["id"] == str(accepted_app.id)
    ]
    assert len(matched) == 1
    assert matched[0]["status"] == "closed"


async def test_at_32_suspending_owner_closes_accepted_request_and_keeps_animal_hidden(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    bolt = await _seed_bruno_animal(engine, "Bolt")
    await _seed_user(engine, CARLA)
    await _make_dina_admin(engine)

    # Bruno accepts Carla's request, reserving Bolt.
    accepted_app = _request(bolt, CARLA)
    accepted_app.accept(UUID(BRUNO["sub"]), "Let's talk!", at=datetime.now(UTC))
    await _save(engine, accepted_app)
    async with async_sessionmaker(engine).begin() as session:
        bolt.reserve()
        await AnimalRepository(session).update(bolt)

    dina_headers = _bearer(issuer.token(**DINA))
    carla_headers = _bearer(issuer.token(**CARLA))

    resp = await client.post(
        f"/admin/users/{BRUNO['sub']}/suspend",
        headers=dina_headers,
    )
    assert resp.status_code == 200

    # The accepted request is closed (so Carla cannot keep messaging), Bolt stays
    # hidden from the catalog, and the historical request stays visible to Carla.
    assert await _status(engine, accepted_app) == S.CLOSED
    catalog_after = await client.get("/animals")
    assert all(a["id"] != str(bolt.id) for a in catalog_after.json())

    carla_sent = await client.get("/me/applications", headers=carla_headers)
    assert carla_sent.status_code == 200
    matched = [item for item in carla_sent.json() if item["id"] == str(accepted_app.id)]
    assert len(matched) == 1
    assert matched[0]["status"] == "closed"

    # Carla can no longer send messages in the closed conversation.
    msg_resp = await client.post(
        f"/applications/{accepted_app.id}/messages",
        json={"body": "Are you still there?"},
        headers=carla_headers,
    )
    assert msg_resp.status_code == 409
