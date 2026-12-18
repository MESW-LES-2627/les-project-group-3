from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from patas_backend.models.notification import (
    NotificationInbox,
    NotificationRepository,
    NotificationView,
)
from patas_backend.models.user import User

# The newest are enough to see what needs attention.
NOTIFICATION_LIST_LIMIT = 30


class NotificationService:
    """In-app notifications (US-32). Each use case owns its transaction."""

    def __init__(self, session_factory: async_sessionmaker[AsyncSession]) -> None:
        self._session_factory = session_factory

    async def list_mine(self, user: User) -> NotificationInbox:
        """The caller's notifications newest first, unread ones picked first when
        there are more, and how many of all are unread."""
        async with self._session_factory() as session:
            notifications = NotificationRepository(session)
            return NotificationInbox(
                notifications=await notifications.list_for(
                    user.id, NOTIFICATION_LIST_LIMIT
                ),
                unread_count=await notifications.count_unread(user.id),
            )

    async def open(self, user: User, notification_id: UUID) -> NotificationView | None:
        """Marks one of the caller's notifications read. None if there is none or it
        is someone else's: to them it does not exist."""
        async with self._session_factory.begin() as session:
            notifications = NotificationRepository(session)
            notification = await notifications.get(notification_id, user.id)
            if notification is None:
                return None
            notification.mark_read(datetime.now(UTC))
            await notifications.update(notification)
            return await notifications.get_view(notification_id, user.id)

    async def read_all(self, user: User) -> int:
        """Marks all of the caller's read; how many are unread after."""
        async with self._session_factory.begin() as session:
            notifications = NotificationRepository(session)
            await notifications.mark_all_read(user.id, datetime.now(UTC))
            return await notifications.count_unread(user.id)

    async def read_conversation(self, user: User, application_id: UUID) -> int:
        """Marks the caller's "new message" notification of that conversation read;
        how many are unread after. Only the caller's rows are touched, so a request
        they are not part of changes nothing and reveals nothing."""
        async with self._session_factory.begin() as session:
            notifications = NotificationRepository(session)
            await notifications.mark_conversation_read(
                user.id, application_id, datetime.now(UTC)
            )
            return await notifications.count_unread(user.id)

    async def delete(self, user: User, notification_id: UUID) -> bool:
        """False if there is none or it is someone else's: to them it does not
        exist."""
        async with self._session_factory.begin() as session:
            return await NotificationRepository(session).delete(
                notification_id, user.id
            )
