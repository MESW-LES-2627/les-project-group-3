from datetime import UTC, datetime
from uuid import uuid4

from patas_backend.models.notification import Notification, NotificationKind

RECIPIENT, APPLICATION = uuid4(), uuid4()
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
