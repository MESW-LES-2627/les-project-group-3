"""A stand-in for Ably in tests: it remembers what would have been published."""

from uuid import UUID

from patas_backend.services.live import LiveData


class RecordingPublisher:
    def __init__(self) -> None:
        self.sent: list[tuple[UUID, str, LiveData]] = []

    async def publish(self, user_id: UUID, name: str, data: LiveData) -> None:
        self.sent.append((user_id, name, data))

    async def close(self) -> None:
        return None

    def for_user(self, user_id: UUID | str) -> list[tuple[str, LiveData]]:
        """What one person's channel received, in order."""
        wanted = UUID(str(user_id))
        return [(name, data) for who, name, data in self.sent if who == wanted]

    def named(self, user_id: UUID | str, name: str) -> list[LiveData]:
        """The notices of one kind that one person's channel received, in order."""
        return [data for sent, data in self.for_user(user_id) if sent == name]


class FailingPublisher(RecordingPublisher):
    """Ably is down: every publish raises."""

    async def publish(self, user_id: UUID, name: str, data: LiveData) -> None:
        raise ConnectionError("Ably is unreachable")
