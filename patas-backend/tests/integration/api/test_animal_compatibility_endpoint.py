import httpx
import pytest
from compatibility_endpoint import (
    ANA,
    CARLA,
    HOME,
    MILO,
    UNKNOWN_ANIMAL,
    _as,
    _preview_url,
    _publish,
    _save_home,
    _url,
)
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker
from token_issuer import TokenIssuer

from patas_backend.models.animal import (
    AnimalCompatibility,
    AnimalRepository,
    FirstTimeOwnerSuitability,
)


async def test_an_unknown_animal_is_404(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    await _save_home(client, issuer, CARLA)

    response = await client.get(
        f"/animals/{UNKNOWN_ANIMAL}/compatibility", headers=_as(issuer, CARLA)
    )

    assert response.status_code == 404
    assert response.json() == {"detail": "Animal not found"}


async def test_an_unpublished_animal_is_404(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    animal = await _publish(engine, **MILO)
    animal.unpublish(by_user_id=ANA.id)
    async with async_sessionmaker(engine).begin() as session:
        await AnimalRepository(session).update(animal)
    await _save_home(client, issuer, CARLA)

    response = await client.get(_url(animal), headers=_as(issuer, CARLA))

    # The detail tells our 404 from the router's "Not Found" for an unknown route.
    assert response.status_code == 404
    assert response.json() == {"detail": "Animal not found"}


async def test_preview_of_an_unknown_animal_is_404(
    client: httpx.AsyncClient, engine: AsyncEngine
) -> None:
    response = await client.post(_preview_url(UNKNOWN_ANIMAL), json=HOME)

    assert response.status_code == 404
    assert response.json() == {"detail": "Animal not found"}


async def test_preview_of_an_unpublished_animal_is_404(
    client: httpx.AsyncClient, engine: AsyncEngine
) -> None:
    animal = await _publish(engine, **MILO)
    animal.unpublish(by_user_id=ANA.id)
    async with async_sessionmaker(engine).begin() as session:
        await AnimalRepository(session).update(animal)

    response = await client.post(_preview_url(animal.id), json=HOME)

    assert response.status_code == 404
    assert response.json() == {"detail": "Animal not found"}


@pytest.mark.parametrize(
    "answers",
    [
        {k: v for k, v in HOME.items() if k != "has_cats"},
        {**HOME, "has_children": "yes"},
        {**HOME, "housing": "castle"},
    ],
    ids=["missing", "loosely-typed", "outside-the-scale"],
)
async def test_preview_rejects_incomplete_or_loosely_typed_answers(
    client: httpx.AsyncClient, engine: AsyncEngine, answers: dict[str, object]
) -> None:
    animal = await _publish(engine, **MILO)

    response = await client.post(_preview_url(animal.id), json=answers)

    assert response.status_code == 422


async def test_preview_rejects_an_unknown_mode(
    client: httpx.AsyncClient, engine: AsyncEngine
) -> None:
    animal = await _publish(engine, **MILO)

    response = await client.post(_preview_url(animal.id, "gentle"), json=HOME)

    assert response.status_code == 422


async def test_preview_scores_the_answers_sent_not_a_saved_profile(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    animal = await _publish(engine, **MILO)
    # Carla's saved home fits time alone in full.
    await _save_home(client, issuer, CARLA, time_away="few_hours")

    saved = await client.get(_url(animal), headers=_as(issuer, CARLA))
    response = await client.post(
        _preview_url(animal.id), json=HOME, headers=_as(issuer, CARLA)
    )

    # Only the body counts; the token is ignored.
    assert saved.json()["score"] == 88
    assert response.status_code == 200
    assert response.json()["score"] == 75


@pytest.mark.parametrize(
    "changes",
    [
        {"housing": "house_with_yard"},
        {"activity": "high"},
        {"time_away": "most_of_day"},
        {"experience": "none"},
        {"has_children": True},
        {"has_dogs": True},
        {"has_cats": True},
    ],
    ids=lambda changes: next(iter(changes)),
)
async def test_preview_counts_every_answer_like_a_saved_profile(
    client: httpx.AsyncClient,
    issuer: TokenIssuer,
    engine: AsyncEngine,
    changes: dict[str, object],
) -> None:
    # An animal each answer matters for, so dropping or mixing up one shows.
    animal = await _publish(
        engine,
        **{**MILO, "suitable_for_first_time_owners": FirstTimeOwnerSuitability.NO},
        behaves_well_with_children=AnimalCompatibility.NO,
        behaves_well_with_dogs=AnimalCompatibility.NO,
        behaves_well_with_cats=AnimalCompatibility.YES,
    )
    await _save_home(client, issuer, CARLA, **changes)

    saved = await client.get(_url(animal), headers=_as(issuer, CARLA))
    preview = await client.post(_preview_url(animal.id), json={**HOME, **changes})

    assert saved.status_code == 200
    assert preview.json() == saved.json()
