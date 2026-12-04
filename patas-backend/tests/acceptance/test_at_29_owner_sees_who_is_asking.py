"""AT-29 (#135), covers US-28 (#120): the owner sees who is asking.

Every test goes through the HTTP endpoints to the real PostgreSQL database.
Bruno adds, updates, and removes his profile photo and description; Ana inspects
his adoption request for Rex in her received requests.
"""

from collections.abc import AsyncIterator
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
import pytest_asyncio
from adoption_endpoint import (
    ANA,
    BRUNO,
    SNAPSHOT,
    S,
    _bearer,
    _request,
    _save,
    _seed_rex,
)
from sqlalchemy.ext.asyncio import AsyncEngine
from token_issuer import AUDIENCE, ISSUER, TokenIssuer

from patas_backend.auth.keys import StaticJwksKeyProvider
from patas_backend.config import Settings
from patas_backend.services.email import InMemoryEmailSender

PUBLIC = "https://pub-test.r2.dev"
RECEIVED = "/me/received-applications"
PRESIGN = "/me/photo/presigned-url"
FIVE_MB = 5 * 1024 * 1024


@pytest_asyncio.fixture
async def storage_client(
    engine: AsyncEngine, migrated_database_url: str, issuer: TokenIssuer
) -> AsyncIterator[httpx.AsyncClient]:
    """Real FastAPI app with R2 storage configured (URL signing happens offline)."""
    from patas_backend.main import create_app

    settings = Settings(
        database_url=migrated_database_url,
        jwt_issuer=ISSUER,
        jwt_audience=AUDIENCE,
        aws_access_key_id="test-key",
        aws_secret_access_key="test-secret",
        aws_s3_endpoint_url="https://account.r2.cloudflarestorage.com",
        aws_storage_bucket_name="patas-test",
        public_upload_url=PUBLIC,
    )
    app = create_app(
        settings=settings,
        key_provider=StaticJwksKeyProvider(issuer.jwks()),
        email_sender=InMemoryEmailSender(),
    )
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://testserver"
    ) as client:
        yield client
    await app.state.engine.dispose()


async def _sign_profile_photo(
    client: httpx.AsyncClient,
    headers: dict[str, str],
    *,
    content_type: str = "image/jpeg",
    size: int = 2048,
) -> dict[str, str]:
    response = await client.post(
        PRESIGN,
        json={"content_type": content_type, "size": size},
        headers=headers,
    )
    assert response.status_code == 200
    return response.json()


async def test_at_29_bruno_adds_photo_and_description_and_ana_sees_them(
    storage_client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_rex(engine)
    bruno_request = _request(rex, BRUNO, S.OPEN)
    await _save(engine, bruno_request)
    bruno = _bearer(issuer.token(**BRUNO))
    ana = _bearer(issuer.token(**ANA))

    signed = await _sign_profile_photo(storage_client, bruno, content_type="image/jpeg")
    assert signed["public_url"].startswith(f"{PUBLIC}/users/{BRUNO['sub']}/")
    assert signed["public_url"].endswith(".jpg")
    query = parse_qs(urlparse(signed["upload_url"]).query)
    assert "content-length" in query["X-Amz-SignedHeaders"][0].split(";")

    saved = await storage_client.patch(
        "/me",
        json={
            "photo_url": signed["public_url"],
            "bio": "  I work remotely and love daily hikes.  ",
        },
        headers=bruno,
    )
    assert saved.status_code == 200

    profile = await storage_client.get("/me", headers=bruno)
    assert profile.status_code == 200
    assert profile.json()["photo_url"] == signed["public_url"]
    assert profile.json()["bio"] == "I work remotely and love daily hikes."

    received = await storage_client.get(RECEIVED, headers=ana)
    assert received.status_code == 200
    items = received.json()
    assert len(items) == 1
    assert items[0]["id"] == str(bruno_request.id)
    assert items[0]["applicant_photo_url"] == signed["public_url"]
    assert items[0]["applicant_bio"] == "I work remotely and love daily hikes."
    assert items[0]["applicant_profile"] == SNAPSHOT.to_json()


@pytest.mark.parametrize(
    "content_type",
    ["application/pdf", "text/plain", "image/gif", "image/svg+xml"],
)
async def test_at_29_a_non_image_file_is_refused_as_a_profile_photo(
    content_type: str,
    storage_client: httpx.AsyncClient,
    issuer: TokenIssuer,
) -> None:
    bruno = _bearer(issuer.token(**BRUNO))

    response = await storage_client.post(
        PRESIGN,
        json={"content_type": content_type, "size": 1024},
        headers=bruno,
    )

    assert response.status_code == 422


async def test_at_29_oversized_non_image_or_foreign_photo_url_is_refused(
    storage_client: httpx.AsyncClient, issuer: TokenIssuer
) -> None:
    bruno = _bearer(issuer.token(**BRUNO))

    too_big = await storage_client.post(
        PRESIGN,
        json={"content_type": "image/jpeg", "size": FIVE_MB + 1},
        headers=bruno,
    )
    assert too_big.status_code == 422

    for bad_url in (
        f"{PUBLIC}/users/{BRUNO['sub']}/resume.pdf",
        "https://tracker.example/avatar.jpg",
        f"{PUBLIC}/users/{ANA['sub']}/avatar.jpg",
    ):
        refused = await storage_client.patch(
            "/me", json={"photo_url": bad_url}, headers=bruno
        )
        assert refused.status_code == 422

    me = await storage_client.get("/me", headers=bruno)
    assert me.json()["photo_url"] is None


async def test_at_29_bruno_changes_and_removes_photo_and_description_and_ana_sees_it(
    storage_client: httpx.AsyncClient, issuer: TokenIssuer, engine: AsyncEngine
) -> None:
    rex = await _seed_rex(engine)
    await _save(engine, _request(rex, BRUNO, S.OPEN))
    bruno = _bearer(issuer.token(**BRUNO))
    ana = _bearer(issuer.token(**ANA))

    first = await _sign_profile_photo(storage_client, bruno, content_type="image/jpeg")
    await storage_client.patch(
        "/me",
        json={"photo_url": first["public_url"], "bio": "First bio"},
        headers=bruno,
    )

    renamed = await storage_client.patch(
        "/me", json={"name": "Bruno Silva"}, headers=bruno
    )
    assert renamed.status_code == 200
    assert renamed.json()["photo_url"] == first["public_url"]
    assert renamed.json()["bio"] == "First bio"

    second = await _sign_profile_photo(storage_client, bruno, content_type="image/png")
    changed = await storage_client.patch(
        "/me",
        json={"photo_url": second["public_url"], "bio": "Updated bio with garden"},
        headers=bruno,
    )
    assert changed.status_code == 200
    after_change = (await storage_client.get(RECEIVED, headers=ana)).json()[0]
    assert after_change["applicant_photo_url"] == second["public_url"]
    assert after_change["applicant_bio"] == "Updated bio with garden"

    removed = await storage_client.patch(
        "/me", json={"photo_url": None, "bio": None}, headers=bruno
    )
    assert removed.status_code == 200
    assert removed.json()["photo_url"] is None
    assert removed.json()["bio"] is None

    after_remove = (await storage_client.get(RECEIVED, headers=ana)).json()[0]
    assert after_remove["applicant_photo_url"] is None
    assert after_remove["applicant_bio"] is None
