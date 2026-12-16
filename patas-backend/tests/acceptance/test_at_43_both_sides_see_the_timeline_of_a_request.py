"""AT-43 (#191): Both sides see the timeline of a request (covers US-26 #118).

Every test goes through the real HTTP endpoints to the real database. Ana owns Rex,
Bruno and Carla are applicants.
"""

from uuid import UUID

import httpx
from adoption_endpoint import ANA, BRUNO, CARLA, _bearer, _seed_rex
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker
from token_issuer import TokenIssuer

from patas_backend.models.matching import EnergyLevel, ExperienceLevel, TimeAway
from patas_backend.models.matchmaker_profile import (
    HousingType,
    MatchmakerProfile,
    MatchmakerProfileRepository,
)


async def _give_profile(engine: AsyncEngine, who: dict[str, str]) -> None:
    async with async_sessionmaker(engine).begin() as session:
        await MatchmakerProfileRepository(session).save(
            MatchmakerProfile(
                user_id=UUID(who["sub"]),
                housing=HousingType.APARTMENT,
                activity=EnergyLevel.MODERATE,
                time_away=TimeAway.FEW_HOURS,
                experience=ExperienceLevel.SOME,
                has_children=False,
                has_dogs=False,
                has_cats=False,
            )
        )


def _timeline_url(application_id: str) -> str:
    return f"/applications/{application_id}/timeline"


async def test_at_43_both_sides_see_full_adoption_timeline_in_order(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Given Ana published Rex and Bruno has a Matchmaker profile
    rex = await _seed_rex(engine)
    await _give_profile(engine, BRUNO)
    ana = _bearer(issuer.token(**ANA))
    bruno = _bearer(issuer.token(**BRUNO))

    # Bruno sends a request with a note
    created = await client.post(
        f"/animals/{rex.id}/applications",
        json={"note": "We have a quiet home near a park."},
        headers=bruno,
    )
    assert created.status_code == 201
    app_id = created.json()["id"]

    # Ana accepts it with a reply note
    accepted = await client.post(
        f"/applications/{app_id}/accept",
        json={"note": "Sounds great, let's meet this weekend!"},
        headers=ana,
    )
    assert accepted.status_code == 200

    # Bruno confirms handover, then Ana confirms handover
    assert (
        await client.post(f"/applications/{app_id}/confirm-handover", headers=bruno)
    ).status_code == 200
    assert (
        await client.post(f"/applications/{app_id}/confirm-handover", headers=ana)
    ).status_code == 200

    # When Ana or Bruno opens the timeline, both see every step in chronological order
    for headers in (ana, bruno):
        response = await client.get(_timeline_url(app_id), headers=headers)
        assert response.status_code == 200
        entries = response.json()
        assert [(e["kind"], e["actor_role"], e["note"]) for e in entries] == [
            ("request_sent", "applicant", "We have a quiet home near a park."),
            ("request_accepted", "owner", "Sounds great, let's meet this weekend!"),
            ("handover_confirmed", "applicant", None),
            ("request_adopted", "owner", None),
        ]
        timestamps = [e["created_at"] for e in entries]
        assert all(ts is not None for ts in timestamps)
        assert timestamps == sorted(timestamps)


async def test_at_43_direct_decline_shows_timeline_without_conversation(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_rex(engine)
    await _give_profile(engine, CARLA)
    ana = _bearer(issuer.token(**ANA))
    carla = _bearer(issuer.token(**CARLA))

    created = await client.post(
        f"/animals/{rex.id}/applications",
        json={"note": "Carla would love to adopt Rex."},
        headers=carla,
    )
    assert created.status_code == 201
    app_id = created.json()["id"]

    declined = await client.post(
        f"/applications/{app_id}/decline",
        json={"note": "Rex needs a yard."},
        headers=ana,
    )
    assert declined.status_code == 200

    for headers in (carla, ana):
        response = await client.get(_timeline_url(app_id), headers=headers)
        assert response.status_code == 200
        entries = response.json()
        assert [(e["kind"], e["actor_role"], e["note"]) for e in entries] == [
            ("request_sent", "applicant", "Carla would love to adopt Rex."),
            ("request_declined", "owner", "Rex needs a yard."),
        ]


async def test_at_43_accept_then_decline_preserves_each_note_separately(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_rex(engine)
    await _give_profile(engine, BRUNO)
    ana = _bearer(issuer.token(**ANA))
    bruno = _bearer(issuer.token(**BRUNO))

    created = await client.post(
        f"/animals/{rex.id}/applications",
        json={"note": "Bruno's intro note"},
        headers=bruno,
    )
    app_id = created.json()["id"]
    await client.post(
        f"/applications/{app_id}/accept",
        json={"note": "Let's chat!"},
        headers=ana,
    )
    await client.post(
        f"/applications/{app_id}/decline",
        json={"note": "Sorry, schedules didn't match."},
        headers=ana,
    )

    for headers in (ana, bruno):
        response = await client.get(_timeline_url(app_id), headers=headers)
        assert response.status_code == 200
        entries = response.json()
        assert [(e["kind"], e["note"]) for e in entries] == [
            ("request_sent", "Bruno's intro note"),
            ("request_accepted", "Let's chat!"),
            ("request_declined", "Sorry, schedules didn't match."),
        ]


async def test_at_43_accept_then_withdraw_preserves_order_and_notes(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_rex(engine)
    await _give_profile(engine, BRUNO)
    ana = _bearer(issuer.token(**ANA))
    bruno = _bearer(issuer.token(**BRUNO))

    created = await client.post(
        f"/animals/{rex.id}/applications",
        json={"note": "Bruno's note"},
        headers=bruno,
    )
    app_id = created.json()["id"]
    await client.post(
        f"/applications/{app_id}/accept",
        json={"note": "Welcome!"},
        headers=ana,
    )
    await client.post(f"/applications/{app_id}/withdraw", headers=bruno)

    response = await client.get(_timeline_url(app_id), headers=ana)
    assert response.status_code == 200
    assert [(e["kind"], e["note"]) for e in response.json()] == [
        ("request_sent", "Bruno's note"),
        ("request_accepted", "Welcome!"),
        ("request_withdrawn", None),
    ]


async def test_at_43_open_request_closed_by_other_adoption_shows_reason(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_rex(engine)
    await _give_profile(engine, BRUNO)
    await _give_profile(engine, CARLA)
    ana = _bearer(issuer.token(**ANA))
    bruno = _bearer(issuer.token(**BRUNO))
    carla = _bearer(issuer.token(**CARLA))

    bruno_app = (
        await client.post(
            f"/animals/{rex.id}/applications",
            json={"note": "Bruno asks"},
            headers=bruno,
        )
    ).json()["id"]
    carla_app = (
        await client.post(
            f"/animals/{rex.id}/applications",
            json={"note": "Carla asks"},
            headers=carla,
        )
    ).json()["id"]

    await client.post(f"/applications/{bruno_app}/accept", json={}, headers=ana)
    await client.post(f"/applications/{bruno_app}/confirm-handover", headers=ana)
    await client.post(f"/applications/{bruno_app}/confirm-handover", headers=bruno)

    response = await client.get(_timeline_url(carla_app), headers=carla)
    assert response.status_code == 200
    assert [(e["kind"], e["actor_role"], e["note"]) for e in response.json()] == [
        ("request_sent", "applicant", "Carla asks"),
        ("request_closed", "system", "Animal was adopted by someone else"),
    ]


async def test_at_43_open_request_closed_by_unpublish_shows_reason(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_rex(engine)
    await _give_profile(engine, CARLA)
    ana = _bearer(issuer.token(**ANA))
    carla = _bearer(issuer.token(**CARLA))

    carla_app = (
        await client.post(
            f"/animals/{rex.id}/applications",
            json={"note": "Carla asks"},
            headers=carla,
        )
    ).json()["id"]

    unpub = await client.post(f"/animals/{rex.id}/unpublish", headers=ana)
    assert unpub.status_code == 200

    response = await client.get(_timeline_url(carla_app), headers=carla)
    assert response.status_code == 200
    assert [(e["kind"], e["actor_role"], e["note"]) for e in response.json()] == [
        ("request_sent", "applicant", "Carla asks"),
        ("request_closed", "system", "Listing was unpublished by the owner"),
    ]


async def test_at_43_third_party_and_visitor_cannot_read_request_timeline(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_rex(engine)
    await _give_profile(engine, BRUNO)
    bruno = _bearer(issuer.token(**BRUNO))
    carla = _bearer(issuer.token(**CARLA))

    app_id = (
        await client.post(
            f"/animals/{rex.id}/applications",
            json={"note": "Private note"},
            headers=bruno,
        )
    ).json()["id"]

    assert (await client.get(_timeline_url(app_id), headers=carla)).status_code == 404
    assert (await client.get(_timeline_url(app_id))).status_code == 401
