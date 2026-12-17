"""Live updates (US-21): tell both sides of a request, at once, what happened to it.

Each person listens to one Ably channel of their own. Only small notices go there;
the text of a conversation never leaves Patas, and the page fetches it from us.
"""

import asyncio
from datetime import datetime
from typing import Protocol
from uuid import UUID

from ably.pubsub.server import create_http_client
from pydantic import TypeAdapter
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from patas_backend.models.adoption import (
    AdoptionApplicationRepository,
    ApplicationAdopted,
    ApplicationDeclined,
    ApplicationWithdrawn,
    HandoverConfirmed,
)
from patas_backend.models.conversation import MessagePosted, MessageRepository
from patas_backend.models.notification import NotificationAdded, NotificationRepository
from patas_backend.services.events import EventDispatcher

# The announcement is awaited before the request answers: Ably being slow must not
# hold every write. Past this, the notice is dropped (the dispatcher logs it) and the
# page still shows the change on its next fetch or reload.
PUBLISH_TIMEOUT_SECONDS = 3.0

# What a notice carries: ids, names, a time, a count. Never the text of a message.
type LiveData = dict[str, str | int | None]

# Times written as the API writes them, so a notice and the list agree.
_DATETIME = TypeAdapter(datetime)


def channel_for(user_id: UUID) -> str:
    """The one channel a person listens to. Their token lets them listen to nothing
    else (the frontend's token route)."""
    return f"user:{user_id}"


class LivePublisher(Protocol):
    async def publish(self, user_id: UUID, name: str, data: LiveData) -> None:
        """Send one notice to one person's channel."""

    async def close(self) -> None:
        """Release what the publisher holds, when the app stops."""


class NullPublisher:
    """No Ably key (local development, CI): nothing is live, and nothing breaks."""

    async def publish(self, user_id: UUID, name: str, data: LiveData) -> None:
        return None

    async def close(self) -> None:
        return None


class AblyPublisher:
    """Publishes through Ably's HTTP API, declared as a server: accounts billed by
    monthly active users refuse the plain `ably` package, and a server is not counted
    as a user."""

    def __init__(self, api_key: str) -> None:
        self._client = create_http_client(key=api_key)

    async def publish(self, user_id: UUID, name: str, data: LiveData) -> None:
        channel = self._client.channels.get(channel_for(user_id))
        await channel.publish(name=name, data=data)

    async def close(self) -> None:
        await self._client.close()


class LiveAnnouncer:
    """Tells both sides of a request, live, what just happened to it.

    Its methods are after-commit handlers (Observer): they read what they need in a
    session of their own, and a failure is logged by the dispatcher, never undoing
    the change that was announced.
    """

    def __init__(
        self,
        publisher: LivePublisher,
        session_factory: async_sessionmaker[AsyncSession],
        timeout_seconds: float = PUBLISH_TIMEOUT_SECONDS,
    ) -> None:
        self._publisher = publisher
        self._session_factory = session_factory
        self._timeout_seconds = timeout_seconds

    async def message_posted(self, event: MessagePosted) -> None:
        async with self._session_factory() as session:
            notice = await MessageRepository(session).get_notice(event.message_id)
        if notice is None:
            return
        data = {
            "application_id": str(notice.application_id),
            "message_id": str(notice.message_id),
            "sender_id": str(notice.sender_id),
            "sender_name": notice.sender_name,
            "sender_username": notice.sender_username,
            "animal_name": notice.animal_name,
            # Text, photo or document: never the text or the file itself.
            "kind": notice.kind.value,
        }
        # Both sides: the sender's other tabs need the message too.
        await self._tell_both(
            notice.owner_id, notice.applicant_id, "message.posted", data
        )

    async def notification_added(self, event: NotificationAdded) -> None:
        """US-39: a new notification, as the recipient's list shows it, with how many
        are now unread, so the header count and the toast need nothing more."""
        async with self._session_factory() as session:
            notifications = NotificationRepository(session)
            view = await notifications.get_view(
                event.notification_id, event.recipient_id
            )
            if view is None:
                return
            unread_count = await notifications.count_unread(event.recipient_id)
        data: LiveData = {
            "id": str(view.id),
            "kind": view.kind.value,
            "application_id": (
                str(view.application_id) if view.application_id is not None else None
            ),
            "animal_name": view.animal_name,
            "other_name": view.other_name,
            "other_username": view.other_username,
            "created_at": _DATETIME.dump_python(view.created_at, mode="json"),
            "unread_count": unread_count,
        }
        if view.animal_id is not None:
            data["animal_id"] = str(view.animal_id)
        if view.report_id is not None:
            data["report_id"] = str(view.report_id)
        if view.report_target is not None:
            data["report_target"] = view.report_target
        # Only the recipient. Whoever acted is never told about their own action,
        # except about an adoption, which both sides are told about (ADR 0045).
        await asyncio.wait_for(
            self._publisher.publish(event.recipient_id, "notification.created", data),
            timeout=self._timeout_seconds,
        )

    async def request_ended(
        self, event: ApplicationDeclined | ApplicationWithdrawn | ApplicationAdopted
    ) -> None:
        # Only a request that had a conversation: one declined while open had none.
        if (
            isinstance(event, ApplicationDeclined | ApplicationWithdrawn)
            and not event.was_accepted
        ):
            return
        await self._request_changed(event.application_id)

    async def handover_confirmed(self, event: HandoverConfirmed) -> None:
        # US-41: the other side's open page then says it can complete the adoption.
        await self._request_changed(event.application_id)

    async def _request_changed(self, application_id: UUID) -> None:
        async with self._session_factory() as session:
            application = await AdoptionApplicationRepository(session).get_by_id(
                application_id
            )
        if application is None:
            return
        data = {
            "application_id": str(application.id),
            "status": application.status.value,
        }
        await self._tell_both(
            application.owner_id, application.applicant_id, "request.changed", data
        )

    async def _tell_both(
        self, owner_id: UUID, applicant_id: UUID, name: str, data: LiveData
    ) -> None:
        # Together, so a failure on one channel does not stop the other, and bounded,
        # so a slow Ably does not hold the request (PUBLISH_TIMEOUT_SECONDS).
        await asyncio.wait_for(
            asyncio.gather(
                self._publisher.publish(owner_id, name, data),
                self._publisher.publish(applicant_id, name, data),
            ),
            timeout=self._timeout_seconds,
        )


def register_live_handlers(
    dispatcher: EventDispatcher, announcer: LiveAnnouncer
) -> None:
    dispatcher.register_after_commit(MessagePosted, announcer.message_posted)
    for ended in (ApplicationDeclined, ApplicationWithdrawn, ApplicationAdopted):
        dispatcher.register_after_commit(ended, announcer.request_ended)
    dispatcher.register_after_commit(HandoverConfirmed, announcer.handover_confirmed)
    dispatcher.register_after_commit(NotificationAdded, announcer.notification_added)
