from datetime import datetime
from typing import Any, NamedTuple
from uuid import UUID

from sqlalchemy import Row, text
from sqlalchemy.ext.asyncio import AsyncSession

from patas_backend.models.notification.notification import (
    Notification,
    NotificationKind,
)
from patas_backend.models.notification.notification_view import NotificationView

# A conversation keeps one unread "new message" notification, which moves to the
# top, so a chat does not flood the list. Other kinds never match the partial index,
# so they are always inserted.
_INSERT = text(
    """
    INSERT INTO patas.notifications
        (id, recipient_id, kind, application_id, animal_id, report_id, created_at)
    VALUES (
        :id, :recipient_id, CAST(:kind AS patas.notification_kind),
        :application_id, :animal_id, :report_id, :created_at
    )
    ON CONFLICT (recipient_id, application_id)
        WHERE kind = 'message_posted' AND read_at IS NULL
    DO UPDATE SET created_at = EXCLUDED.created_at
    -- xmax is 0 on a row this statement inserted, and set on one it updated
    RETURNING id, (xmax = 0) AS is_new
    """
)
# Two opens at once keep the first time.
_UPDATE = text(
    """
    UPDATE patas.notifications SET read_at = :read_at
    WHERE id = :id AND recipient_id = :recipient_id AND read_at IS NULL
    """
)
# Marking read keeps the first time, like _UPDATE: only unread rows change.
_MARK_ALL_READ = text(
    """
    UPDATE patas.notifications SET read_at = :read_at
    WHERE recipient_id = :recipient_id AND read_at IS NULL
    """
)
# Entering a conversation reads its "new message" notification, nothing else.
_MARK_CONVERSATION_READ = text(
    """
    UPDATE patas.notifications SET read_at = :read_at
    WHERE recipient_id = :recipient_id AND application_id = :application_id
      AND kind = 'message_posted' AND read_at IS NULL
    """
)
_DELETE = text(
    "DELETE FROM patas.notifications WHERE id = :id AND recipient_id = :recipient_id"
)
# Every query names the recipient: nobody reads another person's notifications.
_SELECT_ONE = text(
    """
    SELECT id, recipient_id, kind, application_id, animal_id, report_id,
           created_at, read_at
    FROM patas.notifications
    WHERE id = :id AND recipient_id = :recipient_id
    """
)
# Request notifications join their application/animal/other user; moderation
# notifications join their animal or report and never expose a reporter as "other".
_VIEW = """
    SELECT n.id, n.kind, n.application_id, n.animal_id, n.report_id,
           n.created_at, n.read_at,
           CASE
               WHEN r.reported_animal_id IS NOT NULL THEN 'listing'
               WHEN r.reported_request_id IS NOT NULL THEN 'request'
               WHEN r.reported_conversation_id IS NOT NULL THEN 'conversation'
               ELSE NULL
           END AS report_target,
           COALESCE(
               app_an.name, direct_an.name, rep_an.name, rep_app_an.name
           ) AS animal_name,
           CASE
               WHEN n.kind IN (
                   'listing_removed', 'request_removed',
                   'report_resolved', 'report_dismissed'
               )
               THEN NULL
               ELSE u.name
           END AS other_name,
           CASE
               WHEN n.kind IN (
                   'listing_removed', 'request_removed',
                   'report_resolved', 'report_dismissed'
               )
               THEN NULL
               ELSE u.username
           END AS other_username
    FROM patas.notifications n
    LEFT JOIN patas.adoption_applications a ON a.id = n.application_id
    LEFT JOIN patas.animals app_an ON app_an.id = a.animal_id
    -- the other side of the request, as AdoptionApplication.other_side
    LEFT JOIN patas.users u ON u.id = CASE
        WHEN a.owner_id = n.recipient_id THEN a.applicant_id ELSE a.owner_id
    END
    LEFT JOIN patas.animals direct_an ON direct_an.id = n.animal_id
    LEFT JOIN patas.reports r ON r.id = n.report_id
    LEFT JOIN patas.animals rep_an ON rep_an.id = r.reported_animal_id
    LEFT JOIN patas.adoption_applications rep_app
        ON rep_app.id = COALESCE(r.reported_request_id, r.reported_conversation_id)
    LEFT JOIN patas.animals rep_app_an ON rep_app_an.id = rep_app.animal_id
"""
_SELECT_VIEW = text(_VIEW + " WHERE n.id = :id AND n.recipient_id = :recipient_id")
# Unread ones are picked first, so an old unread one beyond the limit can still be
# opened and the count can reach zero; those picked are shown newest first.
# created_at can tie, so id keeps the order the same on every read.
_SELECT_NEWEST = text(
    "SELECT * FROM ("
    + _VIEW
    + """
        WHERE n.recipient_id = :recipient_id
        ORDER BY n.read_at IS NULL DESC, n.created_at DESC, n.id DESC
        LIMIT :limit
    ) shown
    ORDER BY created_at DESC, id DESC
    """
)
_COUNT_UNREAD = text(
    """
    SELECT count(*) FROM patas.notifications
    WHERE recipient_id = :recipient_id AND read_at IS NULL
    """
)


def _view(row: Row[Any]) -> NotificationView:
    return NotificationView(
        id=row.id,
        kind=NotificationKind(row.kind),
        application_id=row.application_id,
        animal_id=row.animal_id,
        report_id=row.report_id,
        report_target=row.report_target,
        animal_name=row.animal_name,
        other_name=row.other_name,
        other_username=row.other_username,
        created_at=row.created_at,
        read_at=row.read_at,
    )


class StoredNotification(NamedTuple):
    """The row a notification was stored in, and whether this insert created it
    (False when a new message was merged into an unread one)."""

    id: UUID
    is_new: bool


class NotificationRepository:
    """Persistence for Notification. The caller owns the transaction; this never
    commits."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add(self, notification: Notification) -> StoredNotification:
        """Where the notification was stored: a new message merged into an unread
        one keeps that row's id, not this notification's, and is not new."""
        result = await self._session.execute(
            _INSERT,
            {
                "id": notification.id,
                "recipient_id": notification.recipient_id,
                "kind": notification.kind.value,
                "application_id": notification.application_id,
                "animal_id": notification.animal_id,
                "report_id": notification.report_id,
                "created_at": notification.created_at,
            },
        )
        row = result.one()
        return StoredNotification(id=row.id, is_new=row.is_new)

    async def update(self, notification: Notification) -> None:
        await self._session.execute(
            _UPDATE,
            {
                "id": notification.id,
                "recipient_id": notification.recipient_id,
                "read_at": notification.read_at,
            },
        )

    async def mark_all_read(self, recipient_id: UUID, at: datetime) -> None:
        """All of the recipient's, also those beyond the list's limit."""
        await self._session.execute(
            _MARK_ALL_READ, {"recipient_id": recipient_id, "read_at": at}
        )

    async def mark_conversation_read(
        self, recipient_id: UUID, application_id: UUID, at: datetime
    ) -> None:
        await self._session.execute(
            _MARK_CONVERSATION_READ,
            {
                "recipient_id": recipient_id,
                "application_id": application_id,
                "read_at": at,
            },
        )

    async def delete(self, notification_id: UUID, recipient_id: UUID) -> bool:
        """False if there is none or it is someone else's."""
        result = await self._session.execute(
            _DELETE, {"id": notification_id, "recipient_id": recipient_id}
        )
        return result.rowcount == 1

    async def get(
        self, notification_id: UUID, recipient_id: UUID
    ) -> Notification | None:
        """The recipient's notification, or None, also when it is someone else's."""
        result = await self._session.execute(
            _SELECT_ONE, {"id": notification_id, "recipient_id": recipient_id}
        )
        row = result.first()
        if row is None:
            return None
        return Notification(
            id=row.id,
            recipient_id=row.recipient_id,
            kind=NotificationKind(row.kind),
            application_id=row.application_id,
            animal_id=row.animal_id,
            report_id=row.report_id,
            created_at=row.created_at,
            read_at=row.read_at,
        )

    async def get_view(
        self, notification_id: UUID, recipient_id: UUID
    ) -> NotificationView | None:
        result = await self._session.execute(
            _SELECT_VIEW, {"id": notification_id, "recipient_id": recipient_id}
        )
        row = result.first()
        return _view(row) if row is not None else None

    async def list_for(self, recipient_id: UUID, limit: int) -> list[NotificationView]:
        """Up to limit of the recipient's notifications, unread ones picked first,
        shown newest first."""
        result = await self._session.execute(
            _SELECT_NEWEST, {"recipient_id": recipient_id, "limit": limit}
        )
        return [_view(row) for row in result]

    async def count_unread(self, recipient_id: UUID) -> int:
        result = await self._session.execute(
            _COUNT_UNREAD, {"recipient_id": recipient_id}
        )
        return result.scalar_one()
