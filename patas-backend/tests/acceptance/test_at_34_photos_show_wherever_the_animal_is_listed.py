"""AT-34 (#140): Photos show wherever the animal is listed.

Through the endpoints to the real database. Ana owns the animal, Carla swipes and
saves it, Bruno asks to adopt it. Every list sends the animal's first photo, or
null when it has none, and the frontend shows that photo or its one placeholder,
linked to the profile. Showing and clicking are checked in the browser.
"""

from typing import Any

import httpx
from compatibility_endpoint import BRUNO, CARLA, _as, _save_home
from matchmaker_swipe_endpoint import _owner_claims, _publish
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import TokenIssuer

from patas_backend.models.animal import Animal

# Not in alphabetical order, so the first photo cannot pass for the smallest.
REX_PHOTOS = [
    "https://media.example/animals/rex-b.jpg",
    "https://media.example/animals/rex-a.jpg",
]
NOTE = "We have room in our home and would love to meet."


def _row(response: httpx.Response, animal: Animal, key: str) -> dict[str, Any]:
    assert response.status_code == 200
    rows = [row for row in response.json() if row[key] == str(animal.id)]
    assert len(rows) == 1
    return rows[0]


async def _photo_in_every_list(
    client: httpx.AsyncClient, issuer: TokenIssuer, animal: Animal
) -> dict[str, str | None]:
    ana = _as(issuer, _owner_claims())
    bruno = _as(issuer, BRUNO)
    carla = _as(issuer, CARLA)
    await _save_home(client, issuer, BRUNO)
    await _save_home(client, issuer, CARLA)

    feed = await client.get("/me/matchmaker/swipes/feed", headers=carla)
    swiped = await client.post(
        "/me/matchmaker/swipes",
        json={"animal_id": str(animal.id), "disposition": "saved"},
        headers=carla,
    )
    requested = await client.post(
        f"/animals/{animal.id}/applications", json={"note": NOTE}, headers=bruno
    )
    assert swiped.status_code == 201
    assert requested.status_code == 201

    saved = await client.get("/me/matchmaker/swipes/saved", headers=carla)
    mine = await client.get("/me/animals", headers=ana)
    received = await client.get("/me/received-applications", headers=ana)
    sent = await client.get("/me/applications", headers=bruno)
    catalog = await client.get("/animals")

    return {
        "Matchmaker feed": _row(feed, animal, "id")["photo_url"],
        "saved animals": _row(saved, animal, "id")["photo_url"],
        "Ana's animals": _row(mine, animal, "id")["photo_url"],
        "Ana's received requests": _row(received, animal, "animal_id")[
            "animal_photo_url"
        ],
        "Bruno's requests": _row(sent, animal, "animal_id")["animal_photo_url"],
        "catalog": _row(catalog, animal, "id")["photo_url"],
    }


async def test_at_34_the_first_photo_shows_in_every_list(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _publish(engine, "Rex", photo_urls=REX_PHOTOS)

    photos = await _photo_in_every_list(client, issuer, rex)

    assert photos == dict.fromkeys(photos, REX_PHOTOS[0])


async def test_at_34_an_animal_without_photos_has_none_in_every_list(
    client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    mia = await _publish(engine, "Mia")

    photos = await _photo_in_every_list(client, issuer, mia)

    assert photos == dict.fromkeys(photos)
