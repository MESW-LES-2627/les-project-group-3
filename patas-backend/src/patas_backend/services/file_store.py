"""Where the files of conversations are kept (US-22): the R2 bucket in production."""

import asyncio
from typing import Protocol

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from patas_backend.config import Settings

# A file is kept while the request's rows are locked (ConversationService.share): a
# hanging R2 must not hold declines and messages of that animal for minutes, as
# botocore's defaults would (60 s, up to 5 attempts).
_GIVE_UP_QUICKLY = Config(
    connect_timeout=5,
    read_timeout=15,
    # One try and one retry in all.
    retries={"total_max_attempts": 2, "mode": "standard"},
)


class FilesUnavailable(Exception):
    """Storage is not set up or did not answer: no file can be kept or opened."""


class FileStore(Protocol):
    async def put(self, key: str, data: bytes, content_type: str) -> None:
        """Keep a file under a key."""

    async def get(self, key: str) -> bytes | None:
        """The file kept under a key, or None if there is none."""


class UnconfiguredFileStore:
    """No R2 settings (local development without keys): files cannot be sent."""

    async def put(self, key: str, data: bytes, content_type: str) -> None:
        raise FilesUnavailable("file storage is not configured")

    async def get(self, key: str) -> bytes | None:
        raise FilesUnavailable("file storage is not configured")


class R2FileStore:
    """Keeps files in the bucket of the animal photos (ADR 0030). The bucket is
    public, so a file stays private only while its random key stays on the server.

    boto3 blocks, so each call runs in a thread and never holds the event loop.
    """

    def __init__(self, settings: Settings) -> None:
        self._bucket = settings.aws_storage_bucket_name
        self._client = boto3.client(
            "s3",
            endpoint_url=settings.aws_s3_endpoint_url,
            region_name="auto",
            aws_access_key_id=settings.aws_access_key_id or None,
            aws_secret_access_key=settings.aws_secret_access_key or None,
            config=_GIVE_UP_QUICKLY,
        )

    async def put(self, key: str, data: bytes, content_type: str) -> None:
        try:
            await asyncio.to_thread(
                self._client.put_object,
                Bucket=self._bucket,
                Key=key,
                Body=data,
                ContentType=content_type,
            )
        except (BotoCoreError, ClientError) as error:
            raise FilesUnavailable("the file could not be kept") from error

    async def get(self, key: str) -> bytes | None:
        try:
            answer = await asyncio.to_thread(
                self._client.get_object, Bucket=self._bucket, Key=key
            )
            data: bytes = await asyncio.to_thread(answer["Body"].read)
            return data
        except ClientError as error:
            if error.response.get("Error", {}).get("Code") in ("NoSuchKey", "404"):
                return None
            raise FilesUnavailable("the file could not be read") from error
        except BotoCoreError as error:
            raise FilesUnavailable("the file could not be read") from error


def build_file_store(settings: Settings) -> FileStore:
    if settings.files_configured:
        return R2FileStore(settings)
    return UnconfiguredFileStore()
