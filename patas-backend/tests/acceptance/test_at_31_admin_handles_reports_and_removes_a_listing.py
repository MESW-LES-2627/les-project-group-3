"""AT-31 (#137, covers US-35 #127 and US-37 #129): an administrator handles reports
and removes a listing.

Every test goes through the endpoints to the real database. Ana owns Rex, Carla
reports him, Bruno has an open request for him, and Dina is the administrator.
"""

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
from compatibility_endpoint import _save_home
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker
from token_issuer import TokenIssuer

from patas_backend.models.animal import Animal
from patas_backend.models.user import User, UserRepository

DINA = {
    "sub": "44444444-4444-4444-4444-444444444444",
    "name": "Dina",
    "email": "dina@example.com",
}
LISTINGS = "/admin/reports/listings"
FEED = "/me/matchmaker/swipes/feed"


async def _make_dina_admin(engine: AsyncEngine) -> None:
    async with async_sessionmaker(engine).begin() as session:
        await UserRepository(session).ensure_exists(
            User.provision(id=UUID(DINA["sub"]), name=DINA["name"], email=DINA["email"])
        )
        await session.execute(
            text("UPDATE patas.users SET is_platform_admin = TRUE WHERE id = :id"),
            {"id": UUID(DINA["sub"])},
        )


async def _carla_reports_rex(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> tuple[Animal, str]:
    rex = await _seed_rex(engine)
    await _make_dina_admin(engine)
    response = await client.post(
        "/reports",
        json={"reason": "Asks for money upfront", "reported_animal_id": str(rex.id)},
        headers=_bearer(issuer.token(**CARLA)),
    )
    assert response.status_code == 201, response.text
    return rex, response.json()["id"]


async def _report_status(engine: AsyncEngine, report_id: str) -> str:
    async with engine.connect() as connection:
        return await connection.scalar(
            text("SELECT status::text FROM patas.reports WHERE id = :id"),
            {"id": UUID(report_id)},
        )


async def test_at_31_the_admin_sees_the_report_with_its_reason_sender_and_date(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Given Carla reported Rex's listing
    rex, report_id = await _carla_reports_rex(client, issuer, engine)

    # When the admin opens the reports
    response = await client.get(LISTINGS, headers=_bearer(issuer.token(**DINA)))

    # Then he sees it with its reason, who sent it and when
    assert response.status_code == 200
    [report] = response.json()
    assert report["id"] == report_id
    assert report["animal_id"] == str(rex.id)
    assert report["reason"] == "Asks for money upfront"
    assert report["reporter"]["id"] == CARLA["sub"]
    assert report["created_at"]


async def test_at_31_removing_the_listing_hides_rex_closes_requests_resolves_report(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Given Carla reported Rex, Bruno has an open request and Rex is in Carla's feed
    rex, report_id = await _carla_reports_rex(client, issuer, engine)
    from_bruno = _request(rex, BRUNO)
    await _save(engine, from_bruno)
    await _save_home(client, issuer, CARLA)
    carla = _bearer(issuer.token(**CARLA))
    feed_before = await client.get(FEED, headers=carla)
    assert str(rex.id) in {item["id"] for item in feed_before.json()}

    # When the admin removes the listing from the report
    response = await client.post(
        f"{LISTINGS}/{report_id}/remove",
        json={"reason": "Selling animals is not allowed"},
        headers=_bearer(issuer.token(**DINA)),
    )

    # Then Rex disappears from the catalog and from searches, the open request is
    # closed, and the report is resolved
    assert response.status_code == 200, response.text
    catalog = (await client.get("/animals")).json()
    assert all(animal["id"] != str(rex.id) for animal in catalog)
    assert (await client.get(f"/animals/{rex.id}")).status_code == 404
    feed_after = await client.get(FEED, headers=carla)
    assert str(rex.id) not in {item["id"] for item in feed_after.json()}
    assert await _status(engine, from_bruno) is S.CLOSED
    assert await _report_status(engine, report_id) == "resolved"


async def test_at_31_dismissing_a_report_keeps_the_listing_and_empties_the_queue(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Given Carla reported Rex's listing
    rex, report_id = await _carla_reports_rex(client, issuer, engine)
    dina = _bearer(issuer.token(**DINA))

    # When the admin dismisses the report
    response = await client.post(f"{LISTINGS}/{report_id}/dismiss", headers=dina)

    # Then the listing stays as it was and the report leaves the waiting list
    assert response.status_code == 204
    assert (await client.get(f"/animals/{rex.id}")).status_code == 200
    catalog = (await client.get("/animals")).json()
    assert any(animal["id"] == str(rex.id) for animal in catalog)
    assert (await client.get(LISTINGS, headers=dina)).json() == []
    assert await _report_status(engine, report_id) == "dismissed"


async def test_at_31_non_admins_cannot_see_reports_or_remove_listings(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Given Carla reported Rex's listing
    rex, report_id = await _carla_reports_rex(client, issuer, engine)

    # When the owner, the reporter or anyone else tries the admin actions
    for person in (ANA, BRUNO, CARLA):
        headers = _bearer(issuer.token(**person))
        listing = await client.get(LISTINGS, headers=headers)
        detail = await client.get(f"{LISTINGS}/{report_id}", headers=headers)
        removal = await client.post(
            f"{LISTINGS}/{report_id}/remove",
            json={"reason": "I don't like it"},
            headers=headers,
        )
        dismissal = await client.post(
            f"{LISTINGS}/{report_id}/dismiss", headers=headers
        )

        # Then every one is refused
        assert listing.status_code == 403
        assert detail.status_code == 403
        assert removal.status_code == 403
        assert dismissal.status_code == 403

    # And nothing changed
    assert (await client.get(f"/animals/{rex.id}")).status_code == 200
    assert await _report_status(engine, report_id) == "pending"
