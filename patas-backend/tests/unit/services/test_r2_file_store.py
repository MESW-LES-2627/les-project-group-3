"""US-22: how the R2 store talks to storage. botocore's own Stubber answers in place of
R2, so nothing leaves the machine."""

import io
from collections.abc import Iterator

import pytest
from botocore.response import StreamingBody
from botocore.stub import Stubber

from patas_backend.config import Settings
from patas_backend.services.file_store import FilesUnavailable, R2FileStore

KEY = "conversations/r1/f1.pdf"


@pytest.fixture
def store() -> R2FileStore:
    return R2FileStore(
        Settings(
            aws_access_key_id="key",
            aws_secret_access_key="secret",
            aws_s3_endpoint_url="https://storage.example",
            aws_storage_bucket_name="patas-test",
        )
    )


@pytest.fixture
def r2(store: R2FileStore) -> Iterator[Stubber]:
    with Stubber(store._client) as stubber:
        yield stubber
        stubber.assert_no_pending_responses()


async def test_a_file_is_kept_in_the_bucket_with_its_type(
    store: R2FileStore, r2: Stubber
) -> None:
    r2.add_response(
        "put_object",
        {},
        {
            "Bucket": "patas-test",
            "Key": KEY,
            "Body": b"%PDF-1.7",
            "ContentType": "application/pdf",
        },
    )

    await store.put(KEY, b"%PDF-1.7", "application/pdf")


async def test_a_kept_file_is_read_back(store: R2FileStore, r2: Stubber) -> None:
    r2.add_response(
        "get_object",
        {"Body": StreamingBody(io.BytesIO(b"%PDF-1.7"), 8)},
        {"Bucket": "patas-test", "Key": KEY},
    )

    assert await store.get(KEY) == b"%PDF-1.7"


async def test_a_missing_file_is_none(store: R2FileStore, r2: Stubber) -> None:
    r2.add_client_error("get_object", "NoSuchKey", http_status_code=404)

    assert await store.get(KEY) is None


async def test_a_storage_error_is_unavailable(store: R2FileStore, r2: Stubber) -> None:
    r2.add_client_error("put_object", "AccessDenied", http_status_code=403)
    r2.add_client_error("get_object", "InternalError", http_status_code=500)

    with pytest.raises(FilesUnavailable):
        await store.put(KEY, b"%PDF-1.7", "application/pdf")
    with pytest.raises(FilesUnavailable):
        await store.get(KEY)


def test_storage_gives_up_quickly_instead_of_holding_the_request(
    store: R2FileStore,
) -> None:
    # A file is kept while the request's rows are locked: a hanging R2 must not hold
    # declines and messages for minutes (botocore waits 60 s, 5 times, by default).
    config = store._client.meta.config
    assert config.connect_timeout == 5
    assert config.read_timeout == 15
    assert config.retries == {"total_max_attempts": 2, "mode": "standard"}
