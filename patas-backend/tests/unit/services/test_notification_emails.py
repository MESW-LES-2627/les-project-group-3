"""The email for each kind of notification (US-33): what it says, where it links,
and that it never carries contact details."""

from datetime import UTC, datetime
from uuid import UUID

import pytest

from patas_backend.models.notification import NotificationKind, NotificationView
from patas_backend.services.notification_emails import (
    NOTIFICATION_EMAILS,
    AccountSuspendedEmail,
    RequestReceivedEmail,
    email_for,
)

REQUEST = UUID("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")
SITE = "https://patas.example"


def _view(
    kind: NotificationKind, *, other: str = "Bruno", animal: str = "Rex"
) -> NotificationView:
    return NotificationView(
        id=UUID("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"),
        kind=kind,
        application_id=REQUEST,
        animal_name=animal,
        other_name=other,
        other_username="bruno_42",
        created_at=datetime(2026, 12, 9, 10, 0, tzinfo=UTC),
        read_at=None,
    )


@pytest.mark.parametrize(
    ("kind", "subject", "sentence", "link"),
    [
        (
            NotificationKind.REQUEST_RECEIVED,
            "New adoption request for Rex",
            "Bruno wants to adopt Rex.",
            f"{SITE}/requests?view=received",
        ),
        (
            NotificationKind.REQUEST_ACCEPTED,
            "Bruno accepted your request for Rex",
            "Bruno accepted your request to adopt Rex.",
            f"{SITE}/requests/{REQUEST}",
        ),
        (
            NotificationKind.REQUEST_DECLINED,
            "Your request for Rex was declined",
            "Bruno declined your request to adopt Rex.",
            f"{SITE}/requests",
        ),
        (
            NotificationKind.MESSAGE_POSTED,
            "New message about Rex",
            "Bruno sent you a message about Rex.",
            f"{SITE}/requests/{REQUEST}",
        ),
    ],
)
def test_each_kind_says_what_happened_and_links_where_the_notification_does(
    kind: NotificationKind, subject: str, sentence: str, link: str
) -> None:
    email = email_for(_view(kind), to="ana@example.com", site_url=SITE)

    assert email is not None
    message = email.message()
    assert message.to == "ana@example.com"
    assert message.subject == subject
    assert sentence in message.text
    assert f"{link}\n" in message.text
    assert message.html is not None
    assert sentence in message.html
    assert f'href="{link}"' in message.html.replace("&amp;", "&")


def test_only_the_us_33_kinds_send_an_email() -> None:
    # US-33 opts in the four kinds there were; a new kind (US-40, US-41) sends no
    # email until its own story adds it (ADR 0043)
    assert set(NOTIFICATION_EMAILS) == {
        NotificationKind.REQUEST_RECEIVED,
        NotificationKind.REQUEST_ACCEPTED,
        NotificationKind.REQUEST_DECLINED,
        NotificationKind.MESSAGE_POSTED,
    }


def test_a_kind_left_out_of_the_list_sends_no_email() -> None:
    only_requests = {NotificationKind.REQUEST_RECEIVED: RequestReceivedEmail}

    email = email_for(
        _view(NotificationKind.MESSAGE_POSTED),
        to="ana@example.com",
        site_url=SITE,
        emails=only_requests,
    )

    assert email is None


def test_names_are_escaped_in_the_html_and_kept_as_written_in_the_text() -> None:
    view = _view(
        NotificationKind.REQUEST_RECEIVED, other="Tom & <b>Jerry</b>", animal="<Rex>"
    )

    message = RequestReceivedEmail(view, to="ana@example.com", site_url=SITE).message()

    assert "Tom & <b>Jerry</b> wants to adopt <Rex>." in message.text
    assert message.html is not None
    assert "<b>" not in message.html
    assert "Tom &amp; &lt;b&gt;Jerry&lt;/b&gt; wants to adopt &lt;Rex&gt;." in (
        message.html
    )


def test_a_site_url_ending_in_a_slash_makes_no_double_slash() -> None:
    message = RequestReceivedEmail(
        _view(NotificationKind.REQUEST_RECEIVED),
        to="ana@example.com",
        site_url=f"{SITE}/",
    ).message()

    assert f"{SITE}/requests?view=received" in message.text
    assert "//requests" not in message.text


@pytest.mark.parametrize("kind", list(NOTIFICATION_EMAILS))
def test_no_email_carries_an_address_or_a_username(kind: NotificationKind) -> None:
    email = email_for(_view(kind), to="ana@example.com", site_url=SITE)

    assert email is not None
    message = email.message()
    assert message.html is not None
    for body in (message.subject, message.text, message.html):
        assert "@" not in body
        assert "bruno_42" not in body


def test_account_suspended_email_explains_the_suspension_and_escapes_html() -> None:
    message = AccountSuspendedEmail(
        to="bruno@example.com",
        name="Bruno <Admin>",
    ).message()

    assert message.to == "bruno@example.com"
    assert message.subject == "Your Patas account has been suspended"
    assert "Hi Bruno <Admin>," in message.text
    assert "suspended" in message.text.lower()
    assert message.html is not None
    assert "Hi Bruno &lt;Admin&gt;," in message.html
    assert "<Admin>" not in message.html
