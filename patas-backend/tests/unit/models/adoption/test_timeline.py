from datetime import UTC, datetime
from uuid import uuid4

from patas_backend.models.adoption import (
    AdoptionApplication,
    ApplicationAccepted,
    ApplicationClosed,
    ApplicationDeclined,
    ApplicationRemovedByAdmin,
    ApplicationSubmitted,
    ProfileSnapshot,
    TimelineActorRole,
    TimelineEntry,
    TimelineEntryKind,
)
from patas_backend.models.matching import EnergyLevel, ExperienceLevel, TimeAway
from patas_backend.models.matchmaker_profile import HousingType

OWNER = uuid4()
APPLICANT = uuid4()
ANIMAL = uuid4()
PROFILE = ProfileSnapshot(
    housing=HousingType.APARTMENT,
    activity=EnergyLevel.MODERATE,
    time_away=TimeAway.FEW_HOURS,
    experience=ExperienceLevel.SOME,
    has_children=False,
    has_dogs=False,
    has_cats=False,
)


def _new_request(note: str = "I would love to adopt Rex.") -> AdoptionApplication:
    return AdoptionApplication.request(
        animal_id=ANIMAL,
        owner_id=OWNER,
        applicant_id=APPLICANT,
        applicant_note=note,
        applicant_profile=PROFILE,
    )


def test_timeline_entry_record_trims_note_and_turns_blank_into_none() -> None:
    app_id = uuid4()
    at = datetime(2026, 12, 16, 12, 0, tzinfo=UTC)

    with_note = TimelineEntry.record(
        application_id=app_id,
        kind=TimelineEntryKind.REQUEST_ACCEPTED,
        actor_role=TimelineActorRole.OWNER,
        note="  Let's meet on Saturday!  ",
        at=at,
    )
    blank_note = TimelineEntry.record(
        application_id=app_id,
        kind=TimelineEntryKind.REQUEST_WITHDRAWN,
        actor_role=TimelineActorRole.APPLICANT,
        note="   ",
        at=at,
    )

    assert with_note.application_id == app_id
    assert with_note.kind is TimelineEntryKind.REQUEST_ACCEPTED
    assert with_note.actor_role is TimelineActorRole.OWNER
    assert with_note.note == "Let's meet on Saturday!"
    assert with_note.created_at == at
    assert with_note.id != blank_note.id
    assert blank_note.note is None


def test_request_submitted_event_carries_cleaned_applicant_note() -> None:
    app = _new_request("  Quiet home with a yard.  ")

    events = app.pull_events()

    assert events == [
        ApplicationSubmitted(
            application_id=app.id,
            animal_id=ANIMAL,
            note="Quiet home with a yard.",
        )
    ]


def test_accept_then_decline_preserves_each_note_on_its_own_event() -> None:
    app = _new_request("Please consider me.")
    app.pull_events()

    app.accept(OWNER, "  Happy to meet you!  ")
    app.decline(OWNER, "  Found another arrangement.  ")

    events = app.pull_events()
    assert events == [
        ApplicationAccepted(
            application_id=app.id,
            animal_id=ANIMAL,
            note="Happy to meet you!",
        ),
        ApplicationDeclined(
            application_id=app.id,
            animal_id=ANIMAL,
            was_accepted=True,
            note="Found another arrangement.",
        ),
    ]


def test_close_carries_optional_reason_on_event() -> None:
    app = _new_request()
    app.pull_events()

    app.close(reason="Animal was adopted by someone else")

    events = app.pull_events()
    assert events == [
        ApplicationClosed(
            application_id=app.id,
            animal_id=ANIMAL,
            reason="Animal was adopted by someone else",
        )
    ]


def test_admin_removal_carries_cleaned_reason_on_event() -> None:
    app = _new_request()
    app.pull_events()

    app.remove_by_admin("  Spam request  ")

    events = app.pull_events()
    assert events == [
        ApplicationRemovedByAdmin(
            application_id=app.id,
            animal_id=ANIMAL,
            was_accepted=False,
            reason="Spam request",
        )
    ]
