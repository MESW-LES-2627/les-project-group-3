"""Shared R2 / S3 photo upload signing and ownership checks."""

import uuid
from dataclasses import dataclass
from uuid import UUID

import boto3

from patas_backend.config import Settings

ALLOWED_IMAGE_TYPES: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
ALLOWED_IMAGE_EXTENSIONS: tuple[str, ...] = tuple(ALLOWED_IMAGE_TYPES.values())

MAX_PHOTO_BYTES = 5 * 1024 * 1024
UPLOAD_URL_LIFETIME_SECONDS = 300


class UploadsNotConfigured(Exception):
    """Photo storage credentials or public URL are not configured."""


class UnsupportedImageType(ValueError):
    """The requested upload content type is not an allowed image format."""


class InvalidUploadUrl(ValueError):
    """A submitted photo URL does not belong to the caller's Patas uploads."""


@dataclass(frozen=True, slots=True)
class PresignedPhotoUpload:
    upload_url: str
    public_url: str


class PhotoStorage:
    """Signs direct-to-R2 photo uploads and verifies uploaded photo URLs."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def presign_upload(
        self, *, scope: str, owner_id: UUID, content_type: str, size: int
    ) -> PresignedPhotoUpload:
        if not self._settings.uploads_configured:
            raise UploadsNotConfigured("Photo uploads are not configured")
        extension = ALLOWED_IMAGE_TYPES.get(content_type)
        if extension is None:
            raise UnsupportedImageType(
                "Unsupported image type. Use JPEG, PNG, or WebP."
            )

        file_name = f"{scope}/{owner_id}/{uuid.uuid4()}{extension}"
        s3_client = boto3.client(
            "s3",
            endpoint_url=self._settings.aws_s3_endpoint_url,
            region_name="auto",
            # Passed explicitly so credentials loaded from .env work too (boto3
            # alone only reads the process environment).
            aws_access_key_id=self._settings.aws_access_key_id or None,
            aws_secret_access_key=self._settings.aws_secret_access_key or None,
        )
        upload_url = s3_client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": self._settings.aws_storage_bucket_name,
                "Key": file_name,
                "ContentType": content_type,
                "ContentLength": size,
            },
            ExpiresIn=UPLOAD_URL_LIFETIME_SECONDS,
        )
        public_base = self._settings.public_upload_url.rstrip("/")
        return PresignedPhotoUpload(
            upload_url=upload_url,
            public_url=f"{public_base}/{file_name}",
        )

    def ensure_own_url(
        self,
        url: str,
        *,
        scope: str,
        owner_id: UUID,
        require_image_extension: bool = False,
    ) -> None:
        """Verify that `url` is a Patas upload owned by `owner_id` under `scope`."""
        public_base = self._settings.public_upload_url.strip().rstrip("/")
        if not public_base:
            raise InvalidUploadUrl("Photos must be uploaded through Patas")
        prefix = f"{public_base}/{scope}/{owner_id}/"
        if not url.startswith(prefix):
            raise InvalidUploadUrl("Photos must be uploaded through Patas")
        remainder = url[len(prefix) :]
        if not remainder or "/" in remainder or "?" in remainder or "#" in remainder:
            raise InvalidUploadUrl("Photos must be uploaded through Patas")
        if require_image_extension and not remainder.lower().endswith(
            ALLOWED_IMAGE_EXTENSIONS
        ):
            raise InvalidUploadUrl("Profile photo must be a JPEG, PNG, or WebP image.")
