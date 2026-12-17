from datetime import UTC, date, datetime
from uuid import UUID, uuid4

import pytest

from patas_backend.models.adoption import (
    AdoptionApplication,
    ApplicationAccepted,
    ApplicationAdopted,
    ApplicationClosed,
    ApplicationDeclined,
    ApplicationRemovedByAdmin,
    ApplicationStatus,
    ApplicationSubmitted,
    ApplicationUnauthorized,
    ApplicationWithdrawn,
    HandoverConfirmed,
    HandoverItem,
    InvalidApplication,
    InvalidTransition,
    OwnerCannotApply,
    ProfileSnapshot,
)
from patas_backend.models.adoption.state import STATES
from patas_backend.models.conversation import (
    Attachment,
    InvalidMessage,
    LogEntry,
    MessageKind,
    MessagePosted,
)
from patas_backend.models.matching import EnergyLevel, ExperienceLevel, TimeAway
from patas_backend.models.matchmaker_profile import HousingType

S = ApplicationStatus
OWNER, APPLICANT, STRANGER, ANIMAL = uuid4(), uuid4(), uuid4(), uuid4()
NOW = datetime(2026, 11, 7, 12, 0, tzinfo=UTC)
LATER = datetime(2026, 11, 8, 9, 30, tzinfo=UTC)
SNAPSHOT = ProfileSnapshot(
    housing=HousingType.APARTMENT,
    activity=EnergyLevel.MODERATE,
    time_away=TimeAway.HALF_DAY,
    experience=ExperienceLevel.SOME,
    has_children=False,
    has_dogs=True,
    has_cats=False,
)


def _new_request(**overrides: object) -> AdoptionApplication:
    return AdoptionApplication.request(
        **{
            "animal_id": ANIMAL,
            "owner_id": OWNER,
            "applicant_id": APPLICANT,
            "applicant_note": "Hello",
            "applicant_profile": SNAPSHOT,
            **overrides,
        }
    )


def _request(**overrides: object) -> AdoptionApplication:
    application = _new_request(**overrides)
    application.pull_events()  # the submission; tests below look at what follows
    return application


def _application(status: S = S.OPEN) -> AdoptionApplication:
    application = _request()
    application.status = status  # the state is derived from the status
    return application


# action -> (who does it, {status it may start from: status it ends in})
ACTIONS = {
    "accept": (OWNER, {S.OPEN: S.ACCEPTED}),
    "decline": (OWNER, {S.OPEN: S.DECLINED, S.ACCEPTED: S.DECLINED}),
    "withdraw": (APPLICANT, {S.OPEN: S.WITHDRAWN, S.ACCEPTED: S.WITHDRAWN}),
    "close": (
        None,
        {S.OPEN: S.CLOSED, S.ACCEPTED: S.CLOSED},
    ),  # the system, not a person
}
ALLOWED = [
    (action, source, target)
    for action, (_, moves) in ACTIONS.items()
    for source, target in moves.items()
]
REFUSED = [
    (action, status)
    for action, (_, moves) in ACTIONS.items()
    for status in S
    if status not in moves
]


def _perform(application: AdoptionApplication, action: str) -> None:
    actor, _ = ACTIONS[action]
    method = getattr(application, action)
    if actor is None:
        method()
    else:
        method(actor)


# --- a new request ----------------------------------------------------------


def test_a_new_request_is_open_and_carries_the_applicants_snapshot() -> None:
    application = _request()

    assert application.status is S.OPEN
    assert application.applicant_profile == SNAPSHOT
    assert application.owner_note is None
    assert application.owner_confirmed_at is None
    assert application.applicant_confirmed_at is None
    assert application.created_at is None


def test_each_request_gets_its_own_id() -> None:
    assert _request().id != _request().id


def test_a_new_request_records_that_it_was_submitted() -> None:
    application = _new_request()

    assert application.pull_events() == [
        ApplicationSubmitted(
            application_id=application.id, animal_id=ANIMAL, note="Hello"
        )
    ]
    assert application.pull_events() == []


def test_the_other_side_of_the_owner_is_the_applicant_and_back() -> None:
    application = _request()

    assert application.other_side(OWNER) == APPLICANT
    assert application.other_side(APPLICANT) == OWNER


def test_a_stranger_has_no_other_side() -> None:
    with pytest.raises(ApplicationUnauthorized):
        _request().other_side(STRANGER)


def test_the_applicant_cannot_be_the_owner() -> None:
    with pytest.raises(InvalidApplication):
        _request(applicant_id=OWNER)
    # Loading from the database goes through the constructor, not request().
    with pytest.raises(InvalidApplication):
        AdoptionApplication(
            id=uuid4(),
            animal_id=ANIMAL,
            owner_id=OWNER,
            applicant_id=OWNER,
            applicant_note="Hello",
            applicant_profile=SNAPSHOT,
        )


def test_an_owner_applying_for_their_own_animal_is_a_distinct_error() -> None:
    # The router tells this apart from a bad note: 403 against 422.
    with pytest.raises(OwnerCannotApply):
        _request(applicant_id=OWNER)


@pytest.mark.parametrize("note", ["", "   ", "\n\t "])
def test_a_request_needs_a_note_that_is_not_blank(note: str) -> None:
    with pytest.raises(InvalidApplication, match="note"):
        _request(applicant_note=note)


def test_a_note_of_exactly_1000_characters_is_accepted() -> None:
    assert len(_request(applicant_note="a" * 1000).applicant_note) == 1000


def test_a_note_of_1001_characters_is_refused() -> None:
    with pytest.raises(InvalidApplication, match="1000"):
        _request(applicant_note="a" * 1001)


def test_the_limit_counts_the_trimmed_note_and_the_trimmed_note_is_stored() -> None:
    application = _request(applicant_note="  " + "a" * 1000 + "\n")

    assert application.applicant_note == "a" * 1000


def test_a_blank_note_is_a_bad_note_and_not_an_owner_error() -> None:
    with pytest.raises(InvalidApplication) as raised:
        _request(applicant_note="  ")

    assert not isinstance(raised.value, OwnerCannotApply)


def test_loading_a_stored_request_does_not_apply_the_note_rule() -> None:
    # Rows are loaded through the constructor. A request saved before the rule
    # existed must still load, so the rule belongs to request() alone.
    application = AdoptionApplication(
        id=uuid4(),
        animal_id=ANIMAL,
        owner_id=OWNER,
        applicant_id=APPLICANT,
        applicant_note="",
        applicant_profile=SNAPSHOT,
    )

    assert application.applicant_note == ""


def test_every_status_has_exactly_one_state() -> None:
    assert set(STATES) == set(S)
    assert all(state.status is status for status, state in STATES.items())


# --- which changes each status allows --------------------------------------


@pytest.mark.parametrize(("action", "source", "target"), ALLOWED)
def test_each_allowed_change_moves_the_application(
    action: str, source: S, target: S
) -> None:
    application = _application(source)

    _perform(application, action)

    assert application.status is target


@pytest.mark.parametrize(("action", "status"), REFUSED)
def test_every_other_change_is_refused_and_changes_nothing(
    action: str, status: S
) -> None:
    application = _application(status)

    with pytest.raises(InvalidTransition):
        _perform(application, action)

    assert application.status is status
    assert application.pull_events() == []


@pytest.mark.parametrize("status", [s for s in S if s is not S.ACCEPTED])
def test_a_handover_can_only_be_confirmed_while_accepted(status: S) -> None:
    application = _application(status)

    with pytest.raises(InvalidTransition):
        application.confirm_handover(OWNER, NOW)

    assert application.owner_confirmed_at is None
    assert application.status is status


# --- who may do what --------------------------------------------------------


@pytest.mark.parametrize("actor", [APPLICANT, STRANGER])
@pytest.mark.parametrize("action", ["accept", "decline"])
def test_only_the_owner_can_accept_or_decline(action: str, actor: object) -> None:
    application = _application()

    with pytest.raises(ApplicationUnauthorized):
        getattr(application, action)(actor)

    assert application.status is S.OPEN


@pytest.mark.parametrize("actor", [OWNER, STRANGER])
def test_only_the_applicant_can_withdraw(actor: object) -> None:
    application = _application()

    with pytest.raises(ApplicationUnauthorized):
        application.withdraw(actor)

    assert application.status is S.OPEN


def test_only_the_owner_or_the_applicant_can_confirm_a_handover() -> None:
    application = _application(S.ACCEPTED)

    with pytest.raises(ApplicationUnauthorized):
        application.confirm_handover(STRANGER, NOW)

    assert application.owner_confirmed_at is None
    assert application.applicant_confirmed_at is None


def test_who_is_asking_is_checked_before_the_status() -> None:
    application = _application(S.DECLINED)

    with pytest.raises(ApplicationUnauthorized):
        application.accept(STRANGER)


# --- the owner's note -------------------------------------------------------


@pytest.mark.parametrize("action", ["accept", "decline"])
def test_the_owner_note_is_kept_trimmed(action: str) -> None:
    application = _application()

    getattr(application, action)(OWNER, "  Welcome  ")

    assert application.owner_note == "Welcome"


@pytest.mark.parametrize("note", [None, "   "])
@pytest.mark.parametrize("action", ["accept", "decline"])
def test_a_blank_or_missing_note_is_stored_as_none(
    action: str, note: str | None
) -> None:
    application = _application()

    getattr(application, action)(OWNER, note)

    assert application.owner_note is None


@pytest.mark.parametrize("action", ["accept", "decline"])
def test_an_owner_note_of_exactly_1000_characters_is_accepted(action: str) -> None:
    application = _application()

    getattr(application, action)(OWNER, "a" * 1000)

    assert application.owner_note == "a" * 1000


@pytest.mark.parametrize("action", ["accept", "decline"])
def test_an_owner_note_of_1001_characters_is_refused_and_changes_nothing(
    action: str,
) -> None:
    application = _application()

    with pytest.raises(InvalidApplication, match="1000"):
        getattr(application, action)(OWNER, "a" * 1001)

    assert application.status is S.OPEN
    assert application.owner_note is None
    assert application.pull_events() == []


@pytest.mark.parametrize("action", ["accept", "decline"])
def test_the_owner_limit_counts_the_trimmed_note(action: str) -> None:
    application = _application()

    getattr(application, action)(OWNER, "  " + "a" * 1000 + "\n")

    assert application.owner_note == "a" * 1000


# --- events -----------------------------------------------------------------


def test_accepting_records_one_event_that_can_be_pulled_once() -> None:
    application = _application()

    application.accept(OWNER)

    expected = ApplicationAccepted(application_id=application.id, animal_id=ANIMAL)
    assert application.pull_events() == [expected]
    assert application.pull_events() == []


@pytest.mark.parametrize(
    ("source", "was_accepted"), [(S.OPEN, False), (S.ACCEPTED, True)]
)
def test_declining_says_whether_the_request_had_been_accepted(
    source: S, was_accepted: bool
) -> None:
    application = _application(source)

    application.decline(OWNER)

    expected = ApplicationDeclined(
        application_id=application.id, animal_id=ANIMAL, was_accepted=was_accepted
    )
    assert application.pull_events() == [expected]


@pytest.mark.parametrize(
    ("source", "was_accepted"), [(S.OPEN, False), (S.ACCEPTED, True)]
)
def test_withdrawing_says_whether_the_request_had_been_accepted(
    source: S, was_accepted: bool
) -> None:
    application = _application(source)

    application.withdraw(APPLICANT)

    expected = ApplicationWithdrawn(
        application_id=application.id, animal_id=ANIMAL, was_accepted=was_accepted
    )
    assert application.pull_events() == [expected]


@pytest.mark.parametrize(
    ("source", "was_accepted"), [(S.OPEN, False), (S.ACCEPTED, True)]
)
def test_closing_says_whether_the_request_had_been_accepted(
    source: S, was_accepted: bool
) -> None:
    application = _application(source)

    application.close()

    expected = ApplicationClosed(
        application_id=application.id, animal_id=ANIMAL, was_accepted=was_accepted
    )
    assert application.pull_events() == [expected]


@pytest.mark.parametrize(
    ("source", "was_accepted"), [(S.OPEN, False), (S.ACCEPTED, True)]
)
def test_closing_carries_its_reason_for_the_timeline(
    source: S, was_accepted: bool
) -> None:
    # US-26 + US-36: a suspension closes open and accepted requests with a reason.
    application = _application(source)

    application.close(reason="  A participant's account was suspended  ")

    expected = ApplicationClosed(
        application_id=application.id,
        animal_id=ANIMAL,
        was_accepted=was_accepted,
        reason="A participant's account was suspended",
    )
    assert application.pull_events() == [expected]


# --- confirming the handover ------------------------------------------------


def test_each_side_confirms_with_its_own_time() -> None:
    by_owner = _application(S.ACCEPTED)
    by_applicant = _application(S.ACCEPTED)

    by_owner.confirm_handover(OWNER, NOW)
    by_applicant.confirm_handover(APPLICANT, LATER)

    assert (by_owner.owner_confirmed_at, by_owner.applicant_confirmed_at) == (NOW, None)
    assert (by_applicant.owner_confirmed_at, by_applicant.applicant_confirmed_at) == (
        None,
        LATER,
    )


@pytest.mark.parametrize(("first", "second"), [(OWNER, APPLICANT), (APPLICANT, OWNER)])
def test_the_second_confirmation_adopts_in_either_order(
    first: object, second: object
) -> None:
    application = _application(S.ACCEPTED)

    application.confirm_handover(first, NOW)
    assert application.status is S.ACCEPTED
    # US-41: the first confirmation says who confirmed, so the other side is told
    assert application.pull_events() == [
        HandoverConfirmed(
            application_id=application.id, animal_id=ANIMAL, confirmed_by=first
        )
    ]

    application.confirm_handover(second, LATER)

    assert application.status is S.ADOPTED
    assert application.owner_confirmed_at is not None
    assert application.applicant_confirmed_at is not None
    # The second one only adopts: no "the other side confirmed" for the first side
    expected = ApplicationAdopted(
        application_id=application.id, animal_id=ANIMAL, confirmed_by=second
    )
    assert application.pull_events() == [expected]


@pytest.mark.parametrize("side", [OWNER, APPLICANT])
def test_a_side_cannot_confirm_twice(side: object) -> None:
    application = _application(S.ACCEPTED)
    application.confirm_handover(side, NOW)
    application.pull_events()

    with pytest.raises(InvalidTransition):
        application.confirm_handover(side, LATER)

    assert application.status is S.ACCEPTED
    assert NOW in (application.owner_confirmed_at, application.applicant_confirmed_at)
    # A refused confirmation tells nobody again
    assert application.pull_events() == []


@pytest.mark.parametrize(
    ("action", "actor", "final"),
    [("decline", OWNER, S.DECLINED), ("withdraw", APPLICANT, S.WITHDRAWN)],
)
def test_a_confirmation_survives_a_later_decline_or_withdrawal(
    action: str, actor: object, final: S
) -> None:
    application = _application(S.ACCEPTED)
    application.confirm_handover(OWNER, NOW)

    getattr(application, action)(actor)

    assert application.status is final
    assert application.owner_confirmed_at == NOW


# --- the handover checklist -------------------------------------------------

NOTES = HandoverItem.CARE_NOTES
BOOKLET = HandoverItem.VACCINATION_BOOKLET


@pytest.mark.parametrize("actor", [OWNER, APPLICANT])
def test_either_side_ticks_and_unticks_while_accepted(actor: object) -> None:
    application = _application(S.ACCEPTED)

    application.set_handover_item(actor, NOTES, True)
    assert application.handover_checked == {NOTES}

    application.set_handover_item(actor, NOTES, False)
    assert application.handover_checked == frozenset()


def test_ticking_twice_is_the_same_as_ticking_once() -> None:
    application = _application(S.ACCEPTED)

    application.set_handover_item(OWNER, NOTES, True)
    application.set_handover_item(APPLICANT, NOTES, True)

    assert application.handover_checked == {NOTES}


def test_a_tick_by_one_side_survives_the_other_sides_tick() -> None:
    application = _application(S.ACCEPTED)

    application.set_handover_item(OWNER, NOTES, True)
    application.set_handover_item(APPLICANT, BOOKLET, True)

    assert application.handover_checked == {NOTES, BOOKLET}


def test_a_new_application_has_nothing_ticked() -> None:
    assert _request().handover_checked == frozenset()


@pytest.mark.parametrize("status", [s for s in S if s is not S.ACCEPTED])
def test_the_checklist_only_changes_while_accepted(status: S) -> None:
    application = _application(status)

    with pytest.raises(InvalidTransition):
        application.set_handover_item(OWNER, NOTES, True)

    assert application.handover_checked == frozenset()
    assert application.pull_events() == []


def test_a_stranger_cannot_change_the_checklist() -> None:
    application = _application(S.ACCEPTED)

    with pytest.raises(ApplicationUnauthorized):
        application.set_handover_item(STRANGER, NOTES, True)

    assert application.handover_checked == frozenset()


def test_who_is_asking_is_checked_before_the_status_for_the_checklist() -> None:
    application = _application(S.OPEN)

    with pytest.raises(ApplicationUnauthorized):
        application.set_handover_item(STRANGER, NOTES, True)


@pytest.mark.parametrize("ending", ["decline", "withdraw", "adopt"])
def test_the_ticks_stay_as_they_were_when_the_request_ends(ending: str) -> None:
    application = _application(S.ACCEPTED)
    application.set_handover_item(OWNER, NOTES, True)

    if ending == "decline":
        application.decline(OWNER)
    elif ending == "withdraw":
        application.withdraw(APPLICANT)
    else:
        application.confirm_handover(OWNER, NOW)
        application.confirm_handover(APPLICANT, LATER)

    assert application.handover_checked == {NOTES}
    with pytest.raises(InvalidTransition):
        application.set_handover_item(OWNER, NOTES, False)
    assert application.handover_checked == {NOTES}


# US-21: the conversation opens when the request is accepted.


def test_accepting_records_when_and_opens_the_conversation() -> None:
    application = _request()

    application.accept(OWNER, at=NOW)

    assert application.accepted_at == NOW
    assert application.has_conversation


def test_an_open_request_has_no_conversation() -> None:
    application = _request()

    assert application.accepted_at is None
    assert not application.has_conversation


def test_a_refused_accept_records_no_time() -> None:
    application = _application(S.DECLINED)

    with pytest.raises(InvalidTransition):
        application.accept(OWNER, at=NOW)

    assert application.accepted_at is None


@pytest.mark.parametrize(
    ("user", "expected"), [(OWNER, True), (APPLICANT, True), (STRANGER, False)]
)
def test_only_the_owner_and_the_applicant_are_participants(
    user: object, expected: bool
) -> None:
    assert _request().is_participant(user) is expected  # type: ignore[arg-type]


# US-21: only an accepted request's two sides can write in its conversation.


@pytest.mark.parametrize("sender", [OWNER, APPLICANT])
def test_both_sides_can_write_while_accepted(sender: object) -> None:
    application = _application(S.ACCEPTED)

    message = application.post_message(sender, " Hi ", NOW)  # type: ignore[arg-type]

    assert message.application_id == application.id
    assert message.sender_id == sender
    assert message.body == "Hi"
    assert application.status is S.ACCEPTED
    assert application.pull_events() == [
        MessagePosted(
            application_id=application.id,
            message_id=message.id,
            sender_id=sender,  # type: ignore[arg-type]
        )
    ]


def test_someone_else_cannot_write() -> None:
    application = _application(S.ACCEPTED)

    with pytest.raises(ApplicationUnauthorized):
        application.post_message(STRANGER, "Hi", NOW)

    assert application.pull_events() == []


@pytest.mark.parametrize(
    "status", [S.OPEN, S.DECLINED, S.WITHDRAWN, S.CLOSED, S.ADOPTED]
)
def test_nobody_can_write_unless_accepted(status: S) -> None:
    application = _application(status)

    with pytest.raises(InvalidTransition):
        application.post_message(APPLICANT, "Hi", NOW)

    assert application.pull_events() == []


def test_a_blank_message_records_nothing() -> None:
    application = _application(S.ACCEPTED)

    with pytest.raises(InvalidMessage):
        application.post_message(APPLICANT, "   ", NOW)

    assert application.pull_events() == []


# US-22: files are sent only while accepted, and open only while accepted or adopted.

PHOTO = Attachment(
    kind=MessageKind.PHOTO,
    key="conversations/a/b.jpg",
    name="garden.jpg",
    size=1234,
    content_type="image/jpeg",
)


@pytest.mark.parametrize("sender", [OWNER, APPLICANT])
def test_both_sides_can_share_a_file_while_accepted(sender: object) -> None:
    application = _application(S.ACCEPTED)

    message = application.share_file(sender, PHOTO, NOW)  # type: ignore[arg-type]

    assert message.attachment == PHOTO
    assert message.sender_id == sender
    assert message.application_id == application.id
    assert application.status is S.ACCEPTED
    assert application.pull_events() == [
        MessagePosted(
            application_id=application.id,
            message_id=message.id,
            sender_id=sender,  # type: ignore[arg-type]
        )
    ]


def test_someone_else_cannot_share_a_file() -> None:
    application = _application(S.ACCEPTED)

    with pytest.raises(ApplicationUnauthorized):
        application.share_file(STRANGER, PHOTO, NOW)

    assert application.pull_events() == []


@pytest.mark.parametrize(
    "status", [S.OPEN, S.DECLINED, S.WITHDRAWN, S.CLOSED, S.ADOPTED]
)
def test_nobody_can_share_a_file_unless_accepted(status: S) -> None:
    application = _application(status)

    with pytest.raises(InvalidTransition):
        application.share_file(APPLICANT, PHOTO, NOW)

    assert application.pull_events() == []


@pytest.mark.parametrize(
    ("status", "expected"),
    [
        (S.OPEN, False),
        (S.ACCEPTED, True),
        # The new owner keeps the vaccination record and the rest.
        (S.ADOPTED, True),
        # Ended without an adoption: personal documents stop opening for both.
        (S.DECLINED, False),
        (S.WITHDRAWN, False),
        (S.CLOSED, False),
    ],
)
def test_files_open_only_while_accepted_or_after_adoption(
    status: S, expected: bool
) -> None:
    assert _application(status).files_open is expected


# US-38: a private log, written and changed only while accepted, only by its author.

LOG_DATE = date(2026, 12, 10)


def _log_entry(application: AdoptionApplication, author: UUID) -> LogEntry:
    return LogEntry.write(
        application_id=application.id,
        author_id=author,
        entry_date=LOG_DATE,
        body="Vet visit",
        at=NOW,
    )


@pytest.mark.parametrize("author", [OWNER, APPLICANT])
def test_participant_writes_log_while_accepted(author: UUID) -> None:
    application = _application(S.ACCEPTED)

    entry = application.write_log(author, LOG_DATE, " Vet visit ", NOW)

    assert entry.application_id == application.id
    assert entry.author_id == author
    assert entry.entry_date == LOG_DATE
    assert entry.body == "Vet visit"
    assert application.pull_events() == []

    revised = application.revise_log(author, entry, LOG_DATE, "Changed", LATER)
    assert revised.body == "Changed"
    application.erase_log(author, entry)  # allowed while accepted: does not raise


@pytest.mark.parametrize(
    "status", [S.OPEN, S.DECLINED, S.WITHDRAWN, S.CLOSED, S.ADOPTED]
)
def test_log_refused_in_open_declined_withdrawn_adopted(status: S) -> None:
    application = _application(status)
    entry = _log_entry(application, APPLICANT)

    with pytest.raises(InvalidTransition):
        application.write_log(APPLICANT, LOG_DATE, "Vet visit", NOW)
    with pytest.raises(InvalidTransition):
        application.revise_log(APPLICANT, entry, LOG_DATE, "Changed", LATER)
    with pytest.raises(InvalidTransition):
        application.erase_log(APPLICANT, entry)


def test_stranger_cannot_write_log() -> None:
    application = _application(S.ACCEPTED)

    with pytest.raises(ApplicationUnauthorized):
        application.write_log(STRANGER, LOG_DATE, "Vet visit", NOW)


def test_only_author_revises_or_erases() -> None:
    application = _application(S.ACCEPTED)
    entry = _log_entry(application, APPLICANT)
    other_request = _application(S.ACCEPTED)
    foreign = _log_entry(other_request, APPLICANT)

    for by_user, target in [(OWNER, entry), (STRANGER, entry), (APPLICANT, foreign)]:
        with pytest.raises(ApplicationUnauthorized):
            application.revise_log(by_user, target, LOG_DATE, "Changed", LATER)
        with pytest.raises(ApplicationUnauthorized):
            application.erase_log(by_user, target)


def test_admin_removes_open_request_and_closes_it() -> None:
    application = _application(S.OPEN)

    application.remove_by_admin("  Harassment in note  ")

    assert application.is_removed_by_admin is True
    assert application.admin_removal_reason == "Harassment in note"
    assert application.status is S.CLOSED
    assert application.pull_events() == [
        ApplicationRemovedByAdmin(
            application_id=application.id,
            animal_id=application.animal_id,
            was_accepted=False,
            reason="Harassment in note",
        )
    ]


def test_admin_removes_accepted_request_and_signals_animal_release() -> None:
    application = _application(S.ACCEPTED)

    application.remove_by_admin("Abusive messages")

    assert application.is_removed_by_admin is True
    assert application.admin_removal_reason == "Abusive messages"
    assert application.status is S.CLOSED
    assert application.pull_events() == [
        ApplicationRemovedByAdmin(
            application_id=application.id,
            animal_id=application.animal_id,
            was_accepted=True,
            reason="Abusive messages",
        )
    ]


@pytest.mark.parametrize("status", [S.DECLINED, S.WITHDRAWN, S.CLOSED])
def test_admin_can_remove_already_ended_request(status: S) -> None:
    application = _application(status)

    application.remove_by_admin("Abusive conversation")

    assert application.is_removed_by_admin is True
    assert application.admin_removal_reason == "Abusive conversation"
    assert application.status is status
    assert application.pull_events() == [
        ApplicationRemovedByAdmin(
            application_id=application.id,
            animal_id=application.animal_id,
            was_accepted=False,
            reason="Abusive conversation",
        )
    ]


def test_admin_cannot_remove_adopted_request_or_use_blank_reason_or_repeat() -> None:
    adopted = _application(S.ADOPTED)
    with pytest.raises(InvalidTransition):
        adopted.remove_by_admin("Violation")

    open_app = _application(S.OPEN)
    with pytest.raises(InvalidApplication):
        open_app.remove_by_admin("   ")

    open_app.remove_by_admin("Spam")
    with pytest.raises(InvalidTransition):
        open_app.remove_by_admin("Spam again")
