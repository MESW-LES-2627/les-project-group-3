"""In-transaction timeline handlers (US-26): every transition writes an append-only
timeline entry atomically with the change that caused it.
"""

from uuid import UUID

import pytest
from adoption_factory import (
    Factory,
    World,
    adoption_dispatcher,
    owner_of,
    persist_application,
)

from patas_backend.models.adoption import (
    ApplicationStatus,
    TimelineActorRole,
    TimelineEntry,
    TimelineEntryKind,
    TimelineRepository,
)
from patas_backend.models.animal import AnimalNotAvailable
from patas_backend.models.matching import EnergyLevel, ExperienceLevel, TimeAway
from patas_backend.models.matchmaker_profile import (
    HousingType,
    MatchmakerProfile,
    MatchmakerProfileRepository,
)
from patas_backend.models.report import Report
from patas_backend.models.user import User
from patas_backend.services.adoption import AdoptionService
from patas_backend.services.animals import AnimalService
from patas_backend.services.events import EventDispatcher
from patas_backend.services.reports import ReportService
from patas_backend.services.timeline_handlers import register_timeline_handlers

K = TimelineEntryKind
R = TimelineActorRole
S = ApplicationStatus


def _dispatcher() -> EventDispatcher:
    dispatcher = adoption_dispatcher()
    register_timeline_handlers(dispatcher)
    return dispatcher


def _person(user_id: UUID, name: str) -> User:
    return User.provision(id=user_id, name=name, email=f"{name.lower()}@example.com")


async def _give_profile(factory: Factory, user_id: UUID) -> None:
    async with factory.begin() as session:
        await MatchmakerProfileRepository(session).save(
            MatchmakerProfile(
                user_id=user_id,
                housing=HousingType.APARTMENT,
                activity=EnergyLevel.MODERATE,
                time_away=TimeAway.FEW_HOURS,
                experience=ExperienceLevel.SOME,
                has_children=False,
                has_dogs=False,
                has_cats=False,
            )
        )


async def _entries(factory: Factory, application_id: UUID) -> list[TimelineEntry]:
    async with factory() as session:
        return await TimelineRepository(session).list_for_application(application_id)


async def test_full_adoption_lifecycle_records_every_step_in_order(
    session_factory: Factory, world: World
) -> None:
    await _give_profile(session_factory, world.bruno)
    service = AdoptionService(session_factory, _dispatcher())
    bruno = _person(world.bruno, "Bruno")
    ana = owner_of(world)

    app = await service.request_to_adopt(bruno, world.rex, "I work from home.")
    assert app is not None
    await service.accept(ana, app.id, "Welcome, let's meet!")
    await service.confirm_handover(bruno, app.id)
    await service.confirm_handover(ana, app.id)

    entries = await _entries(session_factory, app.id)
    assert [(e.kind, e.actor_role, e.note) for e in entries] == [
        (K.REQUEST_SENT, R.APPLICANT, "I work from home."),
        (K.REQUEST_ACCEPTED, R.OWNER, "Welcome, let's meet!"),
        (K.HANDOVER_CONFIRMED, R.APPLICANT, None),
        (K.REQUEST_ADOPTED, R.OWNER, None),
    ]
    assert [e.created_at for e in entries] == sorted(e.created_at for e in entries)


async def test_accept_then_decline_preserves_both_notes(
    session_factory: Factory, world: World
) -> None:
    await _give_profile(session_factory, world.bruno)
    service = AdoptionService(session_factory, _dispatcher())
    bruno = _person(world.bruno, "Bruno")
    ana = owner_of(world)

    app = await service.request_to_adopt(bruno, world.rex, "Initial request note")
    assert app is not None
    await service.accept(ana, app.id, "Accepted reply")
    await service.decline(ana, app.id, "Changed my mind")

    entries = await _entries(session_factory, app.id)
    assert [(e.kind, e.actor_role, e.note) for e in entries] == [
        (K.REQUEST_SENT, R.APPLICANT, "Initial request note"),
        (K.REQUEST_ACCEPTED, R.OWNER, "Accepted reply"),
        (K.REQUEST_DECLINED, R.OWNER, "Changed my mind"),
    ]


async def test_failed_transition_rolls_back_timeline_entry(
    session_factory: Factory, world: World
) -> None:
    # Given Bruno is already accepted (Rex is reserved) and Carla has an open request
    await persist_application(
        session_factory, world, applicant=world.bruno, status=S.ACCEPTED
    )
    carla_app = await persist_application(
        session_factory, world, applicant=world.carla, status=S.OPEN
    )
    service = AdoptionService(session_factory, _dispatcher())

    # When Ana tries to accept Carla's request while Rex is reserved
    with pytest.raises(AnimalNotAvailable):
        await service.accept(owner_of(world), carla_app.id, "Should roll back")

    # Then no timeline entry was committed for Carla's request
    assert await _entries(session_factory, carla_app.id) == []


async def test_closing_on_adoption_records_reason(
    session_factory: Factory, world: World
) -> None:
    accepted = await persist_application(
        session_factory, world, applicant=world.bruno, status=S.ACCEPTED
    )
    still_open = await persist_application(
        session_factory, world, applicant=world.carla, status=S.OPEN
    )
    service = AdoptionService(session_factory, _dispatcher())

    await service.confirm_handover(owner_of(world), accepted.id)
    await service.confirm_handover(_person(world.bruno, "Bruno"), accepted.id)

    entries = await _entries(session_factory, still_open.id)
    assert [(e.kind, e.actor_role, e.note) for e in entries] == [
        (K.REQUEST_CLOSED, R.SYSTEM, "Animal was adopted by someone else")
    ]


async def test_closing_on_unpublish_records_reason(
    session_factory: Factory, world: World
) -> None:
    still_open = await persist_application(
        session_factory, world, applicant=world.carla, status=S.OPEN
    )

    await AnimalService(session_factory, _dispatcher()).unpublish(
        owner_of(world), world.rex
    )

    entries = await _entries(session_factory, still_open.id)
    assert [(e.kind, e.actor_role, e.note) for e in entries] == [
        (K.REQUEST_CLOSED, R.SYSTEM, "Listing was unpublished by the owner")
    ]


async def test_admin_request_removal_records_timeline_reason(
    session_factory: Factory, world: World
) -> None:
    carla_app = await persist_application(
        session_factory, world, applicant=world.carla, status=S.OPEN
    )
    reports = ReportService(session_factory, _dispatcher())
    report = await reports.submit(
        Report.file(
            reporter_id=world.ana,
            reason="Abusive",
            reported_request_id=carla_app.id,
        )
    )
    assert report is not None

    await reports.remove_reported_request(report.id, "Violates community guidelines")

    entries = await _entries(session_factory, carla_app.id)
    assert [(e.kind, e.actor_role, e.note) for e in entries] == [
        (K.REQUEST_CLOSED, R.ADMIN, "Violates community guidelines")
    ]


async def test_admin_listing_removal_closes_open_requests_with_reason(
    session_factory: Factory, world: World
) -> None:
    carla_app = await persist_application(
        session_factory, world, applicant=world.carla, status=S.OPEN
    )
    reports = ReportService(session_factory, _dispatcher())
    report = await reports.submit(
        Report.file(
            reporter_id=world.carla,
            reason="Fake listing",
            reported_animal_id=world.rex,
        )
    )
    assert report is not None

    await reports.remove_reported_listing(report.id, "Not a real listing")

    entries = await _entries(session_factory, carla_app.id)
    assert [(e.kind, e.actor_role, e.note) for e in entries] == [
        (K.REQUEST_CLOSED, R.SYSTEM, "Listing was removed by an administrator")
    ]
