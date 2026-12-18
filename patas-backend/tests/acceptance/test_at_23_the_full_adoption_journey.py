"""AT-23 (#77): The full adoption journey.

One test runs the whole journey through the endpoints to the real database, from the
first request to the adopted animal. Ana owns Rex; Bruno and Carla both ask for him.
Nothing is seeded but the people and Rex: every request, answer and confirmation goes
through HTTP.
"""

from uuid import UUID

import httpx
from adoption_endpoint import ANA, BRUNO, CARLA, _bearer, _seed_rex
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import TokenIssuer

PROFILE = "/me/matchmaker-profile"
RECEIVED = "/me/received-applications"
MINE = "/me/applications"
HOUSE = {
    "housing": "house_with_yard",
    "activity": "moderate",
    "time_away": "half_day",
    "experience": "experienced",
    "has_children": False,
    "has_dogs": True,
    "has_cats": False,
}
BRUNO_NOTE = "I have a garden and work from home."
ANA_NOTE = "Come and meet Rex on Saturday."


async def _animal_status(client: httpx.AsyncClient, animal_id: UUID) -> str:
    response = await client.get(f"/animals/{animal_id}")
    assert response.status_code == 200
    return response.json()["adoption_status"]


async def _my_request(
    client: httpx.AsyncClient, headers: dict[str, str]
) -> dict[str, object]:
    response = await client.get(MINE, headers=headers)
    assert response.status_code == 200
    [request] = response.json()
    return request


async def test_at_23_from_the_first_request_to_the_adopted_animal(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_rex(engine)
    ana = _bearer(issuer.token(**ANA))
    bruno = _bearer(issuer.token(**BRUNO))
    carla = _bearer(issuer.token(**CARLA))
    for headers in (bruno, carla):
        saved = await client.put(PROFILE, json=HOUSE, headers=headers)
        assert saved.status_code == 200

    # Given Bruno has a saved profile and Rex is available, when he sends a request
    # with a note, then Ana sees it under open, with the note and his profile.
    assert await _animal_status(client, rex.id) == "available"
    sent = await client.post(
        f"/animals/{rex.id}/applications", json={"note": BRUNO_NOTE}, headers=bruno
    )
    assert sent.status_code == 201
    hers = await client.post(
        f"/animals/{rex.id}/applications", json={"note": "Me too."}, headers=carla
    )
    assert hers.status_code == 201

    received = await client.get(RECEIVED, headers=ana)
    assert received.status_code == 200
    by_applicant = {r["applicant_name"]: r for r in received.json()}
    assert set(by_applicant) == {"Bruno", "Carla"}
    brunos = by_applicant["Bruno"]
    assert brunos["status"] == "open"
    assert brunos["note"] == BRUNO_NOTE
    assert brunos["applicant_profile"] == HOUSE

    # When Ana accepts it with a note, then Bruno sees it accepted with her note,
    # and Rex shows as reserved.
    accepted = await client.post(
        f"/applications/{brunos['id']}/accept", json={"note": ANA_NOTE}, headers=ana
    )
    assert accepted.status_code == 200
    his = await _my_request(client, bruno)
    assert (his["status"], his["owner_note"]) == ("accepted", ANA_NOTE)
    assert await _animal_status(client, rex.id) == "reserved"

    # Carla's request stays open while Rex is reserved.
    assert (await _my_request(client, carla))["status"] == "open"

    # When Ana and Bruno both confirm the handover, then Bruno's request is adopted,
    # Rex is adopted, and Carla's request is closed.
    confirm = f"/applications/{brunos['id']}/confirm-handover"
    first = await client.post(confirm, headers=ana)
    assert first.status_code == 200
    assert first.json()["status"] == "accepted"
    second = await client.post(confirm, headers=bruno)
    assert second.status_code == 200
    assert second.json()["status"] == "adopted"

    assert (await _my_request(client, bruno))["status"] == "adopted"
    assert await _animal_status(client, rex.id) == "adopted"
    assert (await _my_request(client, carla))["status"] == "closed"
    final = await client.get(RECEIVED, headers=ana)
    assert {r["applicant_name"]: r["status"] for r in final.json()} == {
        "Bruno": "adopted",
        "Carla": "closed",
    }
