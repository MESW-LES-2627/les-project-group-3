"""A stand-in for R2 in tests: it keeps the files in memory."""

from patas_backend.services.file_store import FilesUnavailable


class MemoryFileStore:
    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, str]] = {}

    async def put(self, key: str, data: bytes, content_type: str) -> None:
        self.objects[key] = (data, content_type)

    async def get(self, key: str) -> bytes | None:
        stored = self.objects.get(key)
        return stored[0] if stored else None


class UnreadableFileStore(MemoryFileStore):
    """Files are kept, but R2 fails when one is read back."""

    async def get(self, key: str) -> bytes | None:
        raise FilesUnavailable("storage is unreachable")


class FailingFileStore(UnreadableFileStore):
    """R2 is down: every call fails the way the real store reports it."""

    async def put(self, key: str, data: bytes, content_type: str) -> None:
        raise FilesUnavailable("storage is unreachable")
