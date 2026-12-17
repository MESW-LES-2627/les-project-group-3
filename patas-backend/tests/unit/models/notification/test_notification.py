from datetime import UTC, datetime
from uuid import uuid4

import pytest

from patas_backend.models.notification import Notification, NotificationKind

RECIPIENT, APPLICATION, ANIMAL, REPORT = uuid4(), uuid4(), uuid4(), uuid4()
NOW = datetime(2026, 11, 30, 12, 0, tzinfo=UTC)
LATER = datetime(2026, 11, 30, 13, 0, tzinfo=UTC)


def _notification() -> Notification:
    return Notification.about(
        NotificationKind.REQUEST_ACCEPTED,
        recipient_id=RECIPIENT,
        application_id=APPLICATION,
        at=NOW,
    )


def test_a_new_notification_is_unread_and_about_its_request() -> None:
    notification = _notification()

    assert notification.kind is NotificationKind.REQUEST_ACCEPTED
    assert notification.recipient_id == RECIPIENT
    assert notification.application_id == APPLICATION
    assert notification.created_at == NOW
    assert notification.read_at is None
    assert not notification.is_read


def test_each_notification_gets_its_own_id() -> None:
    assert _notification().id != _notification().id


def test_opening_it_marks_it_read_at_that_time() -> None:
    notification = _notification()

    notification.mark_read(LATER)

    assert notification.read_at == LATER
    assert notification.is_read


def test_opening_it_again_keeps_the_first_time() -> None:
    notification = _notification()
    notification.mark_read(NOW)

    notification.mark_read(LATER)

    assert notification.read_at == NOW


def test_moderation_notifications_accept_only_their_target_id() -> None:
    listing = Notification.about(
        NotificationKind.LISTING_REMOVED,
        recipient_id=RECIPIENT,
        animal_id=ANIMAL,
        at=NOW,
    )
    assert listing.animal_id == ANIMAL
    assert listing.application_id is None
    assert listing.report_id is None

    report = Notification.about(
        NotificationKind.REPORT_RESOLVED,
        recipient_id=RECIPIENT,
        report_id=REPORT,
        at=NOW,
    )
    assert report.report_id == REPORT
    assert report.application_id is None
    assert report.animal_id is None


@pytest.mark.parametrize(
    ("kind", "kwargs"),
    [
        (NotificationKind.LISTING_REMOVED, {"application_id": APPLICATION}),
        (
            NotificationKind.LISTING_REMOVED,
            {"animal_id": ANIMAL, "report_id": REPORT},
        ),
        (NotificationKind.REPORT_RESOLVED, {"animal_id": ANIMAL}),
        (NotificationKind.REPORT_DISMISSED, {"application_id": APPLICATION}),
        (NotificationKind.REQUEST_REMOVED, {"animal_id": ANIMAL}),
        (NotificationKind.REQUEST_RECEIVED, {"report_id": REPORT}),
    ],
)
def test_notification_rejects_mismatched_target(
    kind: NotificationKind, kwargs: dict[str, object]
) -> None:
    with pytest.raises(ValueError):
        Notification.about(kind, recipient_id=RECIPIENT, at=NOW, **kwargs)  # type: ignore[arg-type]
