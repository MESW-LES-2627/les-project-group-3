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

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from patas_backend.models.notification import (
    NotificationAdded,
    NotificationKind,
    NotificationRepository,
    NotificationView,
)
from patas_backend.models.user import UserRepository, UserSuspended
from patas_backend.services.email import EmailMessage
from patas_backend.services.email_queue import EmailQueue
from patas_backend.services.events import EventDispatcher


class NotificationEmail(ABC):
    def __init__(self, view: NotificationView, *, to: str, site_url: str) -> None:
        self._view = view
        self._to = to
        self._site_url = site_url.rstrip("/")

    @property
    def other(self) -> str:
        return self._view.other_name or ""

    @property
    def animal(self) -> str:
        return self._view.animal_name or ""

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


class AccountSuspendedEmail:
    """Email informing a user that their Patas account has been suspended (US-36)."""

    def __init__(self, *, to: str, name: str) -> None:
        self._to = to
        self._name = name

    def message(self) -> EmailMessage:
        subject = "Your Patas account has been suspended"
        greeting = f"Hi {self._name},"
        body = (
            "Your Patas account has been suspended by a platform administrator "
            "because it violated the platform rules. You can no longer sign in or "
            "use the platform, your listings have been hidden, and your active "
            "adoption requests have been closed."
        )
        footer = "You're getting this because you have an account on Patas."
        text = f"{greeting}\n\n{body}\n\n{footer}\n"
        html = (
            f"<p>{escape(greeting)}</p>"
            f"<p>{escape(body)}</p>"
            f'<p style="color:#6b7280;font-size:12px">{escape(footer)}</p>'
        )
        return EmailMessage(to=self._to, subject=subject, text=text, html=html)


class NotificationEmailer:
    """Emails the recipient of each new notification (US-33).

    An after-commit handler (Observer), like LiveAnnouncer: it reads what it needs in
    a session of its own and hands the email to the queue, so the request never
    waits for the mail server.
    """

    def __init__(
        self,
        queue: EmailQueue,
        session_factory: async_sessionmaker[AsyncSession],
        site_url: str,
    ) -> None:
        self._queue = queue
        self._session_factory = session_factory
        self._site_url = site_url

    async def notification_added(self, event: NotificationAdded) -> None:
        # A message merged into an unread one: they were already emailed (rule A).
        if not event.is_new:
            return
        async with self._session_factory() as session:
            view = await NotificationRepository(session).get_view(
                event.notification_id, event.recipient_id
            )
            recipient = await UserRepository(session).get(event.recipient_id)
        if view is None or recipient is None:
            return
        email = email_for(view, to=recipient.email, site_url=self._site_url)
        if email is not None:
            await self._queue.put(email.message())

    async def user_suspended(self, event: UserSuspended) -> None:
        async with self._session_factory() as session:
            user = await UserRepository(session).get(event.user_id)
        if user is None:
            return
        await self._queue.put(
            AccountSuspendedEmail(to=user.email, name=user.name).message()
        )


def register_email_handlers(
    dispatcher: EventDispatcher, emailer: NotificationEmailer
) -> None:
    dispatcher.register_after_commit(NotificationAdded, emailer.notification_added)
    dispatcher.register_after_commit(UserSuspended, emailer.user_suspended)
