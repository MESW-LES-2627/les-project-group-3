"""Who is told what (US-32, US-40, US-41), as in-transaction observers of the domain
events: the notification commits or rolls back with the change that caused it, and
the adoption and conversation code do not know notifications exist.

The actor is never told about their own action: each handler picks the other side.
The one exception is an adoption, which both sides are told about (ADR 0045).
"""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from patas_backend.models.adoption import (
    AdoptionApplication,
    AdoptionApplicationRepository,
    ApplicationAccepted,
    ApplicationAdopted,
    ApplicationClosed,
    ApplicationDeclined,
    ApplicationRemovedByAdmin,
    ApplicationSubmitted,
    ApplicationWithdrawn,
    HandoverConfirmed,
)
from patas_backend.models.animal import AnimalRemovedByAdmin, AnimalRepository
from patas_backend.models.conversation import MessagePosted
from patas_backend.models.events import DomainEvent
from patas_backend.models.notification import (
    Notification,
    NotificationAdded,
    NotificationKind,
    NotificationRepository,
)
from patas_backend.models.report import ReportDismissed, ReportResolved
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
    application_id: UUID | None = None,
    *,
    animal_id: UUID | None = None,
    report_id: UUID | None = None,
) -> list[DomainEvent]:
    notification = Notification.about(
        kind,
        recipient_id=recipient_id,
        application_id=application_id,
        animal_id=animal_id,
        report_id=report_id,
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


async def notify_request_withdrawn(
    event: ApplicationWithdrawn, session: AsyncSession
) -> list[DomainEvent]:
    # US-40: whether it was still open or already accepted. Only the applicant
    # withdraws, so the owner is told.
    application = await _application(session, event.application_id)
    return await _notify(
        session,
        NotificationKind.REQUEST_WITHDRAWN,
        application.owner_id,
        application.id,
    )


async def notify_request_closed(
    event: ApplicationClosed, session: AsyncSession
) -> list[DomainEvent]:
    # US-40: the system closes an open request when its animal is adopted by someone
    # else, unpublished, or removed by an administrator. The applicant never did it.
    application = await _application(session, event.application_id)
    return await _notify(
        session,
        NotificationKind.REQUEST_CLOSED,
        application.applicant_id,
        application.id,
    )


async def notify_request_adopted(
    event: ApplicationAdopted, session: AsyncSession
) -> list[DomainEvent]:
    # US-40: both sides, the one who confirmed last included (ADR 0045, decision 2).
    application = await _application(session, event.application_id)
    told: list[DomainEvent] = []
    for recipient_id in (application.owner_id, application.applicant_id):
        told += await _notify(
            session, NotificationKind.REQUEST_ADOPTED, recipient_id, application.id
        )
    return told


async def notify_handover_confirmed(
    event: HandoverConfirmed, session: AsyncSession
) -> list[DomainEvent]:
    # US-41: only the first confirmation has this event, so the other side is asked
    # to confirm too.
    application = await _application(session, event.application_id)
    return await _notify(
        session,
        NotificationKind.HANDOVER_CONFIRMED,
        application.other_side(event.confirmed_by),
        application.id,
    )


async def notify_report_resolved(
    event: ReportResolved, session: AsyncSession
) -> list[DomainEvent]:
    # US-44: inform the reporter that their report resulted in moderation action.
    return await _notify(
        session,
        NotificationKind.REPORT_RESOLVED,
        event.reporter_id,
        report_id=event.report_id,
    )


async def notify_report_dismissed(
    event: ReportDismissed, session: AsyncSession
) -> list[DomainEvent]:
    # US-44: inform the reporter that their report was reviewed and dismissed.
    return await _notify(
        session,
        NotificationKind.REPORT_DISMISSED,
        event.reporter_id,
        report_id=event.report_id,
    )


async def notify_listing_removed(
    event: AnimalRemovedByAdmin, session: AsyncSession
) -> list[DomainEvent]:
    # US-44: inform the listing owner anonymously (never reveal who reported them).
    animal = await AnimalRepository(session).get_by_id(event.animal_id)
    if animal is None:
        raise LookupError(f"animal {event.animal_id} no longer exists")
    return await _notify(
        session,
        NotificationKind.LISTING_REMOVED,
        animal.owner_id,
        animal_id=animal.id,
    )


async def notify_request_removed(
    event: ApplicationRemovedByAdmin, session: AsyncSession
) -> list[DomainEvent]:
    # US-44: inform the reported participant(s) anonymously; never notify the
    # participant who filed the report (they already receive report_resolved).
    application = await _application(session, event.application_id)
    told: list[DomainEvent] = []
    for recipient_id in (application.applicant_id, application.owner_id):
        if recipient_id in event.exclude_recipient_ids:
            continue
        told += await _notify(
            session,
            NotificationKind.REQUEST_REMOVED,
            recipient_id,
            application.id,
        )
    return told


def register_notification_handlers(dispatcher: EventDispatcher) -> None:
    dispatcher.register(ApplicationSubmitted, notify_request_received)
    dispatcher.register(ApplicationAccepted, notify_request_accepted)
    dispatcher.register(ApplicationDeclined, notify_request_declined)
    dispatcher.register(MessagePosted, notify_message_posted)
    # US-40
    dispatcher.register(ApplicationWithdrawn, notify_request_withdrawn)
    dispatcher.register(ApplicationClosed, notify_request_closed)
    dispatcher.register(ApplicationAdopted, notify_request_adopted)
    # US-41
    dispatcher.register(HandoverConfirmed, notify_handover_confirmed)
    # US-44: moderation outcome notifications
    dispatcher.register(ReportResolved, notify_report_resolved)
    dispatcher.register(ReportDismissed, notify_report_dismissed)
    dispatcher.register(AnimalRemovedByAdmin, notify_listing_removed)
    dispatcher.register(ApplicationRemovedByAdmin, notify_request_removed)
