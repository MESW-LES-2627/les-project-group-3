"""The email for each kind of notification (US-33).

One layout, written once in NotificationEmail.message (Template Method); each kind
fills in its blanks. A kind sends an email only if it is in NOTIFICATION_EMAILS:
a new kind sends none until its own story decides it should.

An email names only the other side's display name and the animal, as the
notification does: never an address, and never the text of a message.
"""

from abc import ABC, abstractmethod
from collections.abc import Mapping
from html import escape
from types import MappingProxyType

from patas_backend.models.notification import NotificationKind, NotificationView
from patas_backend.services.email import EmailMessage


class NotificationEmail(ABC):
    def __init__(self, view: NotificationView, *, to: str, site_url: str) -> None:
        self._view = view
        self._to = to
        self._site_url = site_url.rstrip("/")

    @property
    def other(self) -> str:
        return self._view.other_name

    @property
    def animal(self) -> str:
        return self._view.animal_name

    @property
    def conversation_path(self) -> str:
        return f"/requests/{self._view.application_id}"

    @abstractmethod
    def subject(self) -> str: ...

    @abstractmethod
    def sentence(self) -> str: ...

    @abstractmethod
    def button(self) -> str: ...

    @abstractmethod
    def path(self) -> str:
        """Where the link goes: the same place as opening the notification
        (notificationHref in the frontend)."""

    @abstractmethod
    def reason(self) -> str:
        """The footer: why they get this email."""

    def message(self) -> EmailMessage:
        """The layout, the same for every kind."""
        link = self._site_url + self.path()
        text = f"{self.sentence()}\n\n{self.button()}: {link}\n\n{self.reason()}\n"
        html = (
            f"<p>{escape(self.sentence())}</p>"
            f'<p><a href="{escape(link)}">{escape(self.button())}</a></p>'
            f'<p style="color:#6b7280;font-size:12px">{escape(self.reason())}</p>'
        )
        return EmailMessage(to=self._to, subject=self.subject(), text=text, html=html)


class RequestReceivedEmail(NotificationEmail):
    def subject(self) -> str:
        return f"New adoption request for {self.animal}"

    def sentence(self) -> str:
        return f"{self.other} wants to adopt {self.animal}."

    def button(self) -> str:
        return "See the request"

    def path(self) -> str:
        return "/requests?view=received"

    def reason(self) -> str:
        return f"You're getting this because you listed {self.animal} on Patas."


class RequestAcceptedEmail(NotificationEmail):
    def subject(self) -> str:
        return f"{self.other} accepted your request for {self.animal}"

    def sentence(self) -> str:
        return (
            f"{self.other} accepted your request to adopt {self.animal}. "
            "You can now talk in the conversation."
        )

    def button(self) -> str:
        return "Open the conversation"

    def path(self) -> str:
        return self.conversation_path

    def reason(self) -> str:
        return f"You're getting this because you asked to adopt {self.animal} on Patas."


class RequestDeclinedEmail(NotificationEmail):
    def subject(self) -> str:
        return f"Your request for {self.animal} was declined"

    def sentence(self) -> str:
        return f"{self.other} declined your request to adopt {self.animal}."

    def button(self) -> str:
        return "See my requests"

    def path(self) -> str:
        return "/requests"

    def reason(self) -> str:
        return f"You're getting this because you asked to adopt {self.animal} on Patas."


class MessagePostedEmail(NotificationEmail):
    def subject(self) -> str:
        return f"New message about {self.animal}"

    def sentence(self) -> str:
        return f"{self.other} sent you a message about {self.animal}."

    def button(self) -> str:
        return "Open the conversation"

    def path(self) -> str:
        return self.conversation_path

    def reason(self) -> str:
        return (
            f"You're getting this because you're talking about {self.animal} on Patas."
        )


# The opt-in list: only these kinds send an email.
NOTIFICATION_EMAILS: Mapping[NotificationKind, type[NotificationEmail]] = (
    MappingProxyType(
        {
            NotificationKind.REQUEST_RECEIVED: RequestReceivedEmail,
            NotificationKind.REQUEST_ACCEPTED: RequestAcceptedEmail,
            NotificationKind.REQUEST_DECLINED: RequestDeclinedEmail,
            NotificationKind.MESSAGE_POSTED: MessagePostedEmail,
        }
    )
)


def email_for(
    view: NotificationView,
    *,
    to: str,
    site_url: str,
    emails: Mapping[NotificationKind, type[NotificationEmail]] = NOTIFICATION_EMAILS,
) -> NotificationEmail | None:
    """The email for this notification, or None if its kind sends none."""
    email_class = emails.get(view.kind)
    if email_class is None:
        return None
    return email_class(view, to=to, site_url=site_url)
