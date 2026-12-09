"""Sends emails without holding the request that caused them (US-33).

Best effort, like the live notices: a failure is logged and never raised, and an
email still unsent when the process dies is lost. The notification stays the
record of what happened; the email is only a nudge.
"""

import asyncio
import logging
from typing import Protocol

from patas_backend.services.email import EmailMessage, EmailSender

logger = logging.getLogger(__name__)

# At shutdown, how long to wait for emails still being sent.
CLOSE_TIMEOUT_SECONDS = 10.0


async def send_logged(sender: EmailSender, message: EmailMessage) -> None:
    """Send one email; a failure is logged, never raised."""
    try:
        await sender.send(message)
    except Exception:
        logger.exception("could not send the email %r", message.subject)


class EmailQueue(Protocol):
    async def put(self, message: EmailMessage) -> None:
        """Hand over one email to be sent."""

    async def close(self) -> None:
        """Wait for what is still being sent, when the app stops."""


class BackgroundEmailQueue:
    """Each email is sent in a task of its own: put returns at once."""

    def __init__(
        self, sender: EmailSender, close_timeout_seconds: float = CLOSE_TIMEOUT_SECONDS
    ) -> None:
        self._sender = sender
        self._close_timeout_seconds = close_timeout_seconds
        # asyncio keeps only weak references to tasks: holding them here stops one
        # being garbage collected before it has sent its email.
        self._sending: set[asyncio.Task[None]] = set()

    async def put(self, message: EmailMessage) -> None:
        task = asyncio.create_task(send_logged(self._sender, message))
        self._sending.add(task)
        task.add_done_callback(self._sending.discard)

    async def close(self) -> None:
        if not self._sending:
            return
        _, unsent = await asyncio.wait(
            set(self._sending), timeout=self._close_timeout_seconds
        )
        for task in unsent:
            task.cancel()


class ImmediateEmailQueue:
    """Sends before put returns, so tests see the email at once (and the test client
    runs no lifespan to close a background queue)."""

    def __init__(self, sender: EmailSender) -> None:
        self._sender = sender

    async def put(self, message: EmailMessage) -> None:
        await send_logged(self._sender, message)

    async def close(self) -> None:
        return None
