"""AT-35 (#141): A visitor sees how well an animal fits without an account.

That the answers last only while the visitor stays on the site is the frontend's
session cookie, checked by Vitest and in a browser, not here.
"""

import httpx
from compatibility_endpoint import HOME, MILO, _every_table, _preview_url, _publish
from matchmaker_endpoint import _stored_profiles
from sqlalchemy.ext.asyncio import AsyncEngine

from patas_backend.models.animal import AnimalCompatibility
from patas_backend.models.compatibility import rules


async def test_at_35_a_visitor_gets_the_fit_and_why_without_logging_in(
    client: httpx.AsyncClient, engine: AsyncEngine
) -> None:
    animal = await _publish(engine, **MILO)

    response = await client.post(_preview_url(animal.id), json=HOME)

    # The AT-10 worked example, with no token: fits 1.0, 0.5, 1.0, 0.5, so 75.
    assert response.status_code == 200
    assert response.json() == {
        "mode": "loose",
        "score": 75,
        "is_compatible": True,
        "reasons": [
            {"text": rules.ACTIVITY_WORDING.fits, "kind": "strength"},
            {"text": rules.TIME_ALONE_WORDING.partly, "kind": "concern"},
            {"text": rules.EXPERIENCE_WORDING.fits, "kind": "strength"},
            {"text": rules.SPACE_WORDING.partly, "kind": "concern"},
        ],
    }


async def test_at_35_the_visitor_can_choose_how_strict_the_match_is(
    client: httpx.AsyncClient, engine: AsyncEngine
) -> None:
    animal = await _publish(engine, **MILO)

    response = await client.post(_preview_url(animal.id, "strict"), json=HOME)

    assert response.status_code == 200
    assert response.json()["mode"] == "strict"
    assert response.json()["score"] == 56


async def test_at_35_an_animal_not_safe_with_the_visitors_children_is_not_suitable(
    client: httpx.AsyncClient, engine: AsyncEngine
) -> None:
    animal = await _publish(
        engine, behaves_well_with_children=AnimalCompatibility.NO, **MILO
    )

    response = await client.post(
        _preview_url(animal.id), json={**HOME, "has_children": True}
    )

    assert response.status_code == 200
    assert response.json()["is_compatible"] is False
    assert response.json()["score"] == 0
    assert response.json()["reasons"] == [
        {"text": rules.household_wording("children").misfit, "kind": "concern"}
    ]


async def test_at_35_the_visitors_answers_are_never_saved(
    client: httpx.AsyncClient, engine: AsyncEngine
) -> None:
    animal = await _publish(engine, **MILO)
    before = await _every_table(engine)

    loose = await client.post(_preview_url(animal.id), json=HOME)
    strict = await client.post(_preview_url(animal.id, "strict"), json=HOME)

    assert (loose.status_code, strict.status_code) == (200, 200)
    assert await _every_table(engine) == before
    assert await _stored_profiles(engine) == 0
