"""Append-only timeline recording (US-26) as in-transaction observers of domain events.

Each handler writes inside the caller's transaction so timeline entries commit or
roll back atomically with the transition that caused them, without coupling
AdoptionApplication to timeline persistence.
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
    TimelineActorRole,
    TimelineEntry,
    TimelineEntryKind,
    TimelineRepository,
)
from patas_backend.models.events import DomainEvent
from patas_backend.services.events import EventDispatcher


async def _application(
    session: AsyncSession, application_id: UUID
) -> AdoptionApplication:
    application = await AdoptionApplicationRepository(session).get_by_id(application_id)
    if application is None:
        raise LookupError(f"application {application_id} no longer exists")
    return application


async def _record(
    session: AsyncSession,
    *,
    application_id: UUID,
    kind: TimelineEntryKind,
    actor_role: TimelineActorRole | None = None,
    note: str | None = None,
) -> list[DomainEvent]:
    entry = TimelineEntry.record(
        application_id=application_id,
        kind=kind,
        actor_role=actor_role,
        note=note,
        at=datetime.now(UTC),
    )
    await TimelineRepository(session).add(entry)
    return []


async def record_request_sent(
    event: ApplicationSubmitted, session: AsyncSession
) -> list[DomainEvent]:
    return await _record(
        session,
        application_id=event.application_id,
        kind=TimelineEntryKind.REQUEST_SENT,
        actor_role=TimelineActorRole.APPLICANT,
        note=event.note,
    )


async def record_request_accepted(
    event: ApplicationAccepted, session: AsyncSession
) -> list[DomainEvent]:
    return await _record(
        session,
        application_id=event.application_id,
        kind=TimelineEntryKind.REQUEST_ACCEPTED,
        actor_role=TimelineActorRole.OWNER,
        note=event.note,
    )


async def record_request_declined(
    event: ApplicationDeclined, session: AsyncSession
) -> list[DomainEvent]:
    return await _record(
        session,
        application_id=event.application_id,
        kind=TimelineEntryKind.REQUEST_DECLINED,
        actor_role=TimelineActorRole.OWNER,
        note=event.note,
    )


async def record_request_withdrawn(
    event: ApplicationWithdrawn, session: AsyncSession
) -> list[DomainEvent]:
    return await _record(
        session,
        application_id=event.application_id,
        kind=TimelineEntryKind.REQUEST_WITHDRAWN,
        actor_role=TimelineActorRole.APPLICANT,
    )


async def record_handover_confirmed(
    event: HandoverConfirmed, session: AsyncSession
) -> list[DomainEvent]:
    application = await _application(session, event.application_id)
    actor_role = (
        TimelineActorRole.OWNER
        if event.confirmed_by == application.owner_id
        else TimelineActorRole.APPLICANT
    )
    return await _record(
        session,
        application_id=event.application_id,
        kind=TimelineEntryKind.HANDOVER_CONFIRMED,
        actor_role=actor_role,
    )


async def record_request_adopted(
    event: ApplicationAdopted, session: AsyncSession
) -> list[DomainEvent]:
    # The use case dispatches before saving, so whichever side had not yet
    # confirmed in the database is the side completing the adoption now.
    application = await _application(session, event.application_id)
    if application.owner_confirmed_at is None:
        actor_role: TimelineActorRole | None = TimelineActorRole.OWNER
    elif application.applicant_confirmed_at is None:
        actor_role = TimelineActorRole.APPLICANT
    else:
        actor_role = None
    return await _record(
        session,
        application_id=event.application_id,
        kind=TimelineEntryKind.REQUEST_ADOPTED,
        actor_role=actor_role,
    )


async def record_request_closed(
    event: ApplicationClosed, session: AsyncSession
) -> list[DomainEvent]:
    return await _record(
        session,
        application_id=event.application_id,
        kind=TimelineEntryKind.REQUEST_CLOSED,
        actor_role=TimelineActorRole.SYSTEM,
        note=event.reason,
    )


async def record_request_removed_by_admin(
    event: ApplicationRemovedByAdmin, session: AsyncSession
) -> list[DomainEvent]:
    return await _record(
        session,
        application_id=event.application_id,
        kind=TimelineEntryKind.REQUEST_CLOSED,
        actor_role=TimelineActorRole.ADMIN,
        note=event.reason,
    )


def register_timeline_handlers(dispatcher: EventDispatcher) -> None:
    dispatcher.register(ApplicationSubmitted, record_request_sent)
    dispatcher.register(ApplicationAccepted, record_request_accepted)
    dispatcher.register(ApplicationDeclined, record_request_declined)
    dispatcher.register(ApplicationWithdrawn, record_request_withdrawn)
    dispatcher.register(HandoverConfirmed, record_handover_confirmed)
    dispatcher.register(ApplicationAdopted, record_request_adopted)
    dispatcher.register(ApplicationClosed, record_request_closed)
    dispatcher.register(ApplicationRemovedByAdmin, record_request_removed_by_admin)
