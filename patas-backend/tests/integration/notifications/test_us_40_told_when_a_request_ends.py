"""US-40 (#157): who is told when a request ends, through the real use cases and
database, with the handlers wired as the app wires them.

Ana owns Rex, Bruno and Carla ask for him. The admin cases are decision 3 of
ADR 0045: a removed listing tells its open applicants, a removed request tells nobody.
"""

from collections import Counter
from uuid import UUID

import pytest
from adoption_factory import (
    Factory,
    World,
    adoption_dispatcher,
    owner_of,
    persist_application,
)
from sqlalchemy import text

from patas_backend.models.adoption import (
    ApplicationAdopted,
    ApplicationStatus,
)
from patas_backend.models.notification import NotificationAdded
from patas_backend.models.report import Report
from patas_backend.models.user import User
from patas_backend.services.adoption import AdoptionService
from patas_backend.services.animals import AnimalService
from patas_backend.services.events import EventDispatcher
from patas_backend.services.notification_handlers import (
    register_notification_handlers,
)
from patas_backend.services.reports import ReportService

S = ApplicationStatus
_TOLD = text("SELECT recipient_id, kind::text, application_id FROM patas.notifications")


def _dispatcher() -> EventDispatcher:
    # As in main.py: what changes together first, then who is told.
    dispatcher = adoption_dispatcher()
    register_notification_handlers(dispatcher)
    return dispatcher


def _person(user_id: UUID, name: str) -> User:
    return User.provision(id=user_id, name=name, email=f"{name.lower()}@example.com")


async def _told(factory: Factory) -> Counter[tuple[UUID, str, UUID]]:
    """Every notification written, as (recipient, kind, request), with how many."""
    async with factory() as session:
        rows = await session.execute(_TOLD)
    return Counter((row[0], row[1], row[2]) for row in rows)


@pytest.mark.parametrize("status", [S.OPEN, S.ACCEPTED])
async def test_a_withdrawal_tells_only_the_owner(
    session_factory: Factory, world: World, status: ApplicationStatus
) -> None:
    request = await persist_application(
        session_factory, world, applicant=world.bruno, status=status
    )

    await AdoptionService(session_factory, _dispatcher()).withdraw(
        _person(world.bruno, "Bruno"), request.id
    )

    assert await _told(session_factory) == Counter(
        {(world.ana, "request_withdrawn", request.id): 1}
    )


async def test_a_decline_is_still_told_once_as_declined(
    session_factory: Factory, world: World
) -> None:
    # Declining an accepted request ends it too, but it already had its own kind.
    request = await persist_application(
        session_factory, world, applicant=world.bruno, status=S.ACCEPTED
    )

    await AdoptionService(session_factory, _dispatcher()).decline(
        owner_of(world), request.id, None
    )

    assert await _told(session_factory) == Counter(
        {(world.bruno, "request_declined", request.id): 1}
    )


async def test_the_adoption_tells_both_sides_once_and_closes_the_rest(
    session_factory: Factory, world: World
) -> None:
    # Given Bruno is accepted for Rex and Carla's request is still open
    accepted = await persist_application(
        session_factory, world, applicant=world.bruno, status=S.ACCEPTED
    )
    still_open = await persist_application(
        session_factory, world, applicant=world.carla
    )
    service = AdoptionService(session_factory, _dispatcher())

    # When both sides confirm the handover
    await service.confirm_handover(owner_of(world), accepted.id)
    await service.confirm_handover(_person(world.bruno, "Bruno"), accepted.id)

    # Then Ana and Bruno are told once each that Rex was adopted, Carla is told her
    # request was closed, and the only other one is Bruno's "Ana confirmed" (US-41)
    assert await _told(session_factory) == Counter(
        {
            (world.bruno, "handover_confirmed", accepted.id): 1,
            (world.ana, "request_adopted", accepted.id): 1,
            (world.bruno, "request_adopted", accepted.id): 1,
            (world.carla, "request_closed", still_open.id): 1,
        }
    )


async def test_both_adoption_notifications_are_announced_live(
    session_factory: Factory, world: World
) -> None:
    # US-39: each notification written is an event the live notice is sent from.
    request = await persist_application(
        session_factory, world, applicant=world.bruno, status=S.ACCEPTED
    )

    async with session_factory.begin() as session:
        handled = await _dispatcher().dispatch(
            [ApplicationAdopted(application_id=request.id, animal_id=world.rex)],
            session,
        )

    added = [event for event in handled if isinstance(event, NotificationAdded)]
    assert sorted(event.recipient_id for event in added) == sorted(
        [world.ana, world.bruno]
    )
    assert len({event.notification_id for event in added}) == 2


async def test_unpublishing_tells_each_open_applicant_and_not_the_owner(
    session_factory: Factory, world: World
) -> None:
    from_bruno = await persist_application(
        session_factory, world, applicant=world.bruno
    )
    from_carla = await persist_application(
        session_factory, world, applicant=world.carla
    )
    # A request that already ended is not closed again, so it is not told again
    withdrawn = await persist_application(
        session_factory, world, applicant=world.bruno, status=S.WITHDRAWN
    )

    await AnimalService(session_factory, _dispatcher()).unpublish(
        owner_of(world), world.rex
    )

    told = await _told(session_factory)
    assert told == Counter(
        {
            (world.bruno, "request_closed", from_bruno.id): 1,
            (world.carla, "request_closed", from_carla.id): 1,
        }
    )
    assert all(request_id != withdrawn.id for _, _, request_id in told)


async def test_an_admin_removing_the_listing_tells_each_open_applicant(
    session_factory: Factory, world: World
) -> None:
    from_bruno = await persist_application(
        session_factory, world, applicant=world.bruno
    )
    from_carla = await persist_application(
        session_factory, world, applicant=world.carla
    )
    reports = ReportService(session_factory, _dispatcher())
    report = await reports.submit(
        Report.file(
            reporter_id=world.carla,
            reason="Not a real dog",
            reported_animal_id=world.rex,
        )
    )
    assert report is not None

    removed = await reports.remove_reported_listing(report.id, "Fake listing")

    assert removed is not None
    # US-40 tells each open applicant their request was closed (once each),
    # and US-44 tells the owner (listing_removed) and reporter (report_resolved).
    assert await _told(session_factory) == Counter(
        {
            (world.bruno, "request_closed", from_bruno.id): 1,
            (world.carla, "request_closed", from_carla.id): 1,
            (world.ana, "listing_removed", None): 1,
            (world.carla, "report_resolved", None): 1,
        }
    )


@pytest.mark.parametrize("status", [S.OPEN, S.ACCEPTED])
async def test_an_admin_removing_one_request_tells_reporter_and_applicant(
    session_factory: Factory, world: World, status: ApplicationStatus
) -> None:
    request = await persist_application(
        session_factory, world, applicant=world.bruno, status=status
    )
    reports = ReportService(session_factory, _dispatcher())
    report = await reports.submit(
        Report.file(
            reporter_id=world.ana, reason="Rude", reported_request_id=request.id
        )
    )
    assert report is not None

    removed = await reports.remove_reported_request(report.id, "Abusive request")

    assert removed is not None
    assert removed.status is S.CLOSED
    # US-44: reporter (Ana) gets report_resolved; reported creator (Bruno) gets
    # request_removed. Neither gets request_closed.
    assert await _told(session_factory) == Counter(
        {
            (world.ana, "report_resolved", None): 1,
            (world.bruno, "request_removed", request.id): 1,
        }
    )
