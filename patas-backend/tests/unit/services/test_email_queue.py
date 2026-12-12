"""Emails are sent without holding the request, and one failure never stops the next
(US-33)."""

import asyncio
import logging

import pytest

from patas_backend.services.email import EmailMessage, InMemoryEmailSender
from patas_backend.services.email_queue import (
    BackgroundEmailQueue,
    ImmediateEmailQueue,
)


def _email(subject: str) -> EmailMessage:
    return EmailMessage(to="ana@example.com", subject=subject, text="Hello.")


class SlowSender(InMemoryEmailSender):
    """Sends only once the test lets it go."""

    def __init__(self) -> None:
        super().__init__()
        self.go = asyncio.Event()

    async def send(self, message: EmailMessage) -> None:
        await self.go.wait()
        await super().send(message)


class FailsOnceSender(InMemoryEmailSender):
    """The first email fails, as when the mail server is briefly down."""

    def __init__(self) -> None:
        super().__init__()
        self.failed = False

    async def send(self, message: EmailMessage) -> None:
        if not self.failed:
            self.failed = True
            raise ConnectionError("mail server unreachable")
        await super().send(message)


async def test_put_returns_before_the_email_is_sent_and_close_waits_for_it() -> None:
    sender = SlowSender()
    queue = BackgroundEmailQueue(sender)

    await queue.put(_email("New adoption request for Rex"))

    # The request would answer now: nothing is sent yet
    assert sender.sent == ()

    sender.go.set()
    await queue.close()
    assert [m.subject for m in sender.sent] == ["New adoption request for Rex"]


async def test_close_gives_up_on_an_email_that_never_finishes() -> None:
    sender = SlowSender()
    queue = BackgroundEmailQueue(sender, close_timeout_seconds=0.05)

    await queue.put(_email("New message about Rex"))

    await asyncio.wait_for(queue.close(), timeout=1)
    assert sender.sent == ()


@pytest.mark.parametrize("make_queue", [BackgroundEmailQueue, ImmediateEmailQueue])
async def test_a_failed_email_is_logged_and_the_next_one_is_still_sent(
    make_queue: type[BackgroundEmailQueue] | type[ImmediateEmailQueue],
    caplog: pytest.LogCaptureFixture,
) -> None:
    sender = FailsOnceSender()
    queue = make_queue(sender)

    with caplog.at_level(logging.ERROR):
        await queue.put(_email("New adoption request for Rex"))
        await queue.put(_email("New message about Rex"))
        await queue.close()

    assert [m.subject for m in sender.sent] == ["New message about Rex"]
    assert "New adoption request for Rex" in caplog.text
    # The address is not written to the log
    assert "ana@example.com" not in caplog.text


async def test_the_immediate_queue_has_sent_when_put_returns() -> None:
    sender = InMemoryEmailSender()
    queue = ImmediateEmailQueue(sender)

    await queue.put(_email("New message about Rex"))

    assert [m.subject for m in sender.sent] == ["New message about Rex"]
