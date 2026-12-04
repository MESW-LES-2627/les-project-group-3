"""AT-33 (#139): Nearby animals come first in a loose match.

Every test goes through the endpoints to the real database. Bruno is the adopter,
Ana owns the animals and Carla is another adopter.
"""

from dataclasses import replace
from uuid import UUID

import httpx
from compatibility_endpoint import BRUNO, CARLA, HOME, MILO, _as, _save_home, _url
from matchmaker_swipe_endpoint import OWNER, _owner_claims
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker
from token_issuer import TokenIssuer

from patas_backend.models.animal import (
    Animal,
    AnimalRepository,
    AnimalSize,
    District,
    Species,
)
from patas_backend.models.matching import EnergyLevel
from patas_backend.models.user import UserRepository

PROFILE = "/me/matchmaker-profile"
FEED = "/me/matchmaker/swipes/feed"
SAVED = "/me/matchmaker/swipes/saved"
# Fixed ids: the Lisboa animal's id sorts first, so only the district can put the
# Porto animal ahead of it.
IN_LISBOA = UUID("10000000-0000-4000-8000-000000000001")
IN_PORTO = UUID("f0000000-0000-4000-8000-000000000001")
BETTER_IN_LISBOA = UUID("f1000000-0000-4000-8000-000000000001")
# Away half a day is fine for it and it needs little room: a better fit than Milo.
BETTER_FIT = {
    **MILO,
    "tolerance_for_time_alone": EnergyLevel.MODERATE,
    "space_requirement": AnimalSize.SMALL,
}


async def _publish(
    engine: AsyncEngine, animal_id: UUID, district: District, **fields: object
) -> Animal:
    published = Animal.publish(
        owner_id=OWNER.id,
        owner_name=OWNER.name,
        name="Milo",
        species=Species.DOG,
        district=district,
        **fields,  # type: ignore[arg-type]
    )
    animal = replace(published, id=animal_id)
    async with async_sessionmaker(engine).begin() as session:
        await UserRepository(session).ensure_exists(OWNER)
        await AnimalRepository(session).add(animal)
    return animal


async def _publish_equal_fits(engine: AsyncEngine) -> tuple[Animal, Animal]:
    assert str(IN_LISBOA) < str(IN_PORTO)
    in_lisboa = await _publish(engine, IN_LISBOA, District.LISBOA, **MILO)
    in_porto = await _publish(engine, IN_PORTO, District.PORTO, **MILO)
    return in_lisboa, in_porto


async def test_at_33_in_a_loose_match_animals_in_his_district_come_first(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # Given Bruno saved Porto as his district
    await _save_home(client, issuer, BRUNO, district="porto")
    in_lisboa, in_porto = await _publish_equal_fits(engine)
    better = await _publish(engine, BETTER_IN_LISBOA, District.LISBOA, **BETTER_FIT)
    bruno = _as(issuer, BRUNO)

    # When he browses with the loose match
    feed = await client.get(FEED, headers=bruno)

    # Then the Porto animal comes before the equally good fit from Lisboa, and
    # the district never lifts it above a better fit
    assert feed.status_code == 200
    items = feed.json()
    assert [item["id"] for item in items] == [
        str(better.id), str(in_porto.id), str(in_lisboa.id),
    ]  # fmt: skip
    assert items[0]["fit"]["score"] > items[1]["fit"]["score"]
    assert items[1]["fit"] == items[2]["fit"]

    # The saved list is a loose match too, so it keeps the same order.
    for animal in (in_lisboa, in_porto):
        saved = await client.post(
            "/me/matchmaker/swipes",
            json={"animal_id": str(animal.id), "disposition": "saved"},
            headers=bruno,
        )
        assert saved.status_code == 201
    saved_list = await client.get(SAVED, headers=bruno)
    assert [item["id"] for item in saved_list.json()] == [
        str(in_porto.id), str(in_lisboa.id),
    ]  # fmt: skip


async def test_at_33_in_a_strict_match_the_district_changes_nothing(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    animal = await _publish(engine, IN_PORTO, District.PORTO, **MILO)
    bruno = _as(issuer, BRUNO)
    await _save_home(client, issuer, BRUNO)
    before = {
        mode: (await client.get(_url(animal, mode), headers=bruno)).json()
        for mode in ("strict", "loose")
    }

    await _save_home(client, issuer, BRUNO, district="porto")
    after = {
        mode: (await client.get(_url(animal, mode), headers=bruno)).json()
        for mode in ("strict", "loose")
    }

    # The fit itself never sees the district: only the loose ordering does.
    assert before["strict"]["mode"] == "strict"
    assert after == before


async def test_at_33_a_profile_without_a_district_works_as_before(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    # The same answers, with no district at all.
    assert "district" not in HOME
    saved = await client.put(PROFILE, json=HOME, headers=_as(issuer, BRUNO))
    in_lisboa, in_porto = await _publish_equal_fits(engine)

    feed = await client.get(FEED, headers=_as(issuer, BRUNO))

    assert saved.status_code == 200
    assert saved.json()["district"] is None
    # Equal fits keep their usual order, by id.
    assert [item["id"] for item in feed.json()] == [
        str(in_lisboa.id), str(in_porto.id),
    ]  # fmt: skip


async def test_at_33_his_district_stays_private(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    await _save_home(client, issuer, BRUNO, district="porto")
    await _save_home(client, issuer, CARLA)
    # The animal is in Lisboa, so "porto" can only come from Bruno's profile.
    animal = await _publish(engine, IN_LISBOA, District.LISBOA, **MILO)
    sent = await client.post(
        f"/animals/{animal.id}/applications",
        json={"note": "I have a calm home."},
        headers=_as(issuer, BRUNO),
    )
    assert sent.status_code == 201

    received = await client.get(
        "/me/received-applications", headers=_as(issuer, _owner_claims())
    )
    carlas = await client.get(PROFILE, headers=_as(issuer, CARLA))

    # The owner sees his answers, but not where he lives.
    assert received.status_code == 200
    [request] = received.json()
    assert "district" not in request["applicant_profile"]
    assert "porto" not in received.text.lower()
    # Another adopter only ever gets her own profile.
    assert carlas.json()["district"] is None
    assert "porto" not in carlas.text.lower()
