"""Who is told what (US-32), as in-transaction observers of the domain events: the
notification commits or rolls back with the change that caused it, and the adoption
and conversation code do not know notifications exist.

The actor is never told about their own action: each handler picks the other side.
"""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from patas_backend.models.adoption import (
    AdoptionApplication,
    AdoptionApplicationRepository,
    ApplicationAccepted,
    ApplicationDeclined,
    ApplicationSubmitted,
)
from patas_backend.models.conversation import MessagePosted
from patas_backend.models.events import DomainEvent
from patas_backend.models.notification import (
    Notification,
    NotificationAdded,
    NotificationKind,
    NotificationRepository,
)
from patas_backend.services.events import EventDispatcher


async def _application(
    session: AsyncSession, application_id: UUID
) -> AdoptionApplication:
    # Read in the same transaction: the use case has just inserted or locked it, and
    # its owner and applicant never change, so reading before its update is safe.
    application = await AdoptionApplicationRepository(session).get_by_id(application_id)
    if application is None:
        # Unreachable: the event comes from this request, in this transaction.
        raise LookupError(f"application {application_id} no longer exists")
    return application


async def _notify(
    session: AsyncSession,
    kind: NotificationKind,
    recipient_id: UUID,
    application_id: UUID,
) -> list[DomainEvent]:
    notification = Notification.about(
        kind,
        recipient_id=recipient_id,
        application_id=application_id,
        at=datetime.now(UTC),
    )
    stored = await NotificationRepository(session).add(notification)
    # US-39: announced after the commit, to the recipient's live channel.
    return [
        NotificationAdded(
            notification_id=stored.id, recipient_id=recipient_id, is_new=stored.is_new
        )
    ]


async def notify_request_received(
    event: ApplicationSubmitted, session: AsyncSession
) -> list[DomainEvent]:
    application = await _application(session, event.application_id)
    return await _notify(
        session, NotificationKind.REQUEST_RECEIVED, application.owner_id, application.id
    )


async def notify_request_accepted(
    event: ApplicationAccepted, session: AsyncSession
) -> list[DomainEvent]:
    application = await _application(session, event.application_id)
    return await _notify(
        session,
        NotificationKind.REQUEST_ACCEPTED,
        application.applicant_id,
        application.id,
    )


async def notify_request_declined(
    event: ApplicationDeclined, session: AsyncSession
) -> list[DomainEvent]:
    # Whether it was still open or already accepted.
    application = await _application(session, event.application_id)
    return await _notify(
        session,
        NotificationKind.REQUEST_DECLINED,
        application.applicant_id,
        application.id,
    )


async def notify_message_posted(
    event: MessagePosted, session: AsyncSession
) -> list[DomainEvent]:
    application = await _application(session, event.application_id)
    return await _notify(
        session,
        NotificationKind.MESSAGE_POSTED,
        application.other_side(event.sender_id),
        application.id,
    )


def register_notification_handlers(dispatcher: EventDispatcher) -> None:
    dispatcher.register(ApplicationSubmitted, notify_request_received)
    dispatcher.register(ApplicationAccepted, notify_request_accepted)
    dispatcher.register(ApplicationDeclined, notify_request_declined)
    dispatcher.register(MessagePosted, notify_message_posted)
