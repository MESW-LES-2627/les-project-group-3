from urllib.parse import parse_qs, urlparse
from uuid import UUID

import pytest

from patas_backend.config import Settings
from patas_backend.services.storage import (
    InvalidUploadUrl,
    PhotoStorage,
    UnsupportedImageType,
    UploadsNotConfigured,
)

OWNER_ID = UUID("0b1f2a3c-4d5e-4f60-8a7b-9c0d1e2f3a4b")
OTHER_ID = UUID("5c6d7e8f-9a0b-4c1d-8e2f-3a4b5c6d7e8f")
PUBLIC = "https://pub-test.r2.dev"


def _configured_settings() -> Settings:
    return Settings(
        aws_access_key_id="test-key",
        aws_secret_access_key="test-secret",
        aws_s3_endpoint_url="https://account.r2.cloudflarestorage.com",
        aws_storage_bucket_name="patas-test",
        public_upload_url=PUBLIC,
    )


def test_presign_upload_signs_scoped_image_url() -> None:
    storage = PhotoStorage(_configured_settings())

    signed = storage.presign_upload(
        scope="users", owner_id=OWNER_ID, content_type="image/webp", size=2048
    )

    assert signed.public_url.startswith(f"{PUBLIC}/users/{OWNER_ID}/")
    assert signed.public_url.endswith(".webp")
    query = parse_qs(urlparse(signed.upload_url).query)
    assert "content-length" in query["X-Amz-SignedHeaders"][0].split(";")
    assert query["X-Amz-Expires"] == ["300"]


def test_presign_upload_rejects_unconfigured_storage() -> None:
    storage = PhotoStorage(
        Settings(
            aws_access_key_id="",
            aws_secret_access_key="",
            aws_s3_endpoint_url="",
            aws_storage_bucket_name="",
            public_upload_url="",
        )
    )
    with pytest.raises(UploadsNotConfigured):
        storage.presign_upload(
            scope="users", owner_id=OWNER_ID, content_type="image/jpeg", size=100
        )


@pytest.mark.parametrize(
    "bad_type", ["application/pdf", "text/plain", "image/gif", "image/svg+xml"]
)
def test_presign_upload_rejects_non_allowed_image_types(bad_type: str) -> None:
    storage = PhotoStorage(_configured_settings())
    with pytest.raises(UnsupportedImageType):
        storage.presign_upload(
            scope="users", owner_id=OWNER_ID, content_type=bad_type, size=100
        )


def test_ensure_own_url_accepts_own_image_and_rejects_invalid_urls() -> None:
    storage = PhotoStorage(_configured_settings())
    storage.ensure_own_url(
        f"{PUBLIC}/users/{OWNER_ID}/avatar.png",
        scope="users",
        owner_id=OWNER_ID,
        require_image_extension=True,
    )

    with pytest.raises(InvalidUploadUrl, match="uploaded through Patas"):
        storage.ensure_own_url(
            f"{PUBLIC}/users/{OTHER_ID}/avatar.png",
            scope="users",
            owner_id=OWNER_ID,
            require_image_extension=True,
        )

    with pytest.raises(InvalidUploadUrl, match="uploaded through Patas"):
        storage.ensure_own_url(
            f"{PUBLIC}/users/{OWNER_ID}/nested/avatar.png",
            scope="users",
            owner_id=OWNER_ID,
            require_image_extension=True,
        )

    with pytest.raises(InvalidUploadUrl, match="JPEG, PNG, or WebP"):
        storage.ensure_own_url(
            f"{PUBLIC}/users/{OWNER_ID}/document.pdf",
            scope="users",
            owner_id=OWNER_ID,
            require_image_extension=True,
        )


def test_ensure_own_url_rejects_when_public_upload_url_is_empty() -> None:
    storage = PhotoStorage(Settings(public_upload_url=""))
    with pytest.raises(InvalidUploadUrl, match="uploaded through Patas"):
        storage.ensure_own_url(
            f"/users/{OWNER_ID}/avatar.jpg", scope="users", owner_id=OWNER_ID
        )
