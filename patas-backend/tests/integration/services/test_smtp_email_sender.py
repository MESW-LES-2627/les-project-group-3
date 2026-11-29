"""Integration tests for SmtpEmailSender over a real TCP socket.

Uses a minimal in-process asyncio SMTP server on an ephemeral localhost port so
CI verifies real aiosmtplib wire delivery without needing an external mail server.
"""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field

import pytest

from patas_backend.services.email import (
    EmailDeliveryError,
    EmailMessage,
    SmtpConfig,
    SmtpEmailSender,
)


@dataclass
class RecordedSmtpEnvelope:
    mail_from: str = ""
    rcpt_to: list[str] = field(default_factory=list)
    data: str = ""


@asynccontextmanager
async def fake_smtp_server(
    *, reject_rcpt: bool = False
) -> AsyncIterator[tuple[int, list[RecordedSmtpEnvelope]]]:
    received: list[RecordedSmtpEnvelope] = []

    async def handle(
        reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        envelope = RecordedSmtpEnvelope()
        try:
            writer.write(b"220 test.local ESMTP\r\n")
            await writer.drain()

            while line_bytes := await reader.readline():
                line = line_bytes.decode("utf-8", errors="replace").strip()
                upper = line.upper()
                if upper.startswith(("EHLO", "HELO")):
                    writer.write(b"250-test.local\r\n250 OK\r\n")
                elif upper.startswith("MAIL FROM:"):
                    envelope = RecordedSmtpEnvelope(mail_from=line[10:].strip())
                    writer.write(b"250 OK\r\n")
                elif upper.startswith("RCPT TO:"):
                    if reject_rcpt:
                        writer.write(b"550 5.1.1 Mailbox unavailable\r\n")
                    else:
                        envelope.rcpt_to.append(line[8:].strip())
                        writer.write(b"250 OK\r\n")
                elif upper == "DATA":
                    writer.write(b"354 End data with <CR><LF>.<CR><LF>\r\n")
                    await writer.drain()
                    chunks: list[str] = []
                    while data_line := await reader.readline():
                        if data_line == b".\r\n":
                            break
                        chunks.append(data_line.decode("utf-8", errors="replace"))
                    envelope.data = "".join(chunks)
                    received.append(envelope)
                    writer.write(b"250 Queued\r\n")
                elif upper == "QUIT":
                    writer.write(b"221 Bye\r\n")
                    await writer.drain()
                    break
                else:
                    writer.write(b"250 OK\r\n")
                await writer.drain()
        finally:
            writer.close()
            await writer.wait_closed()

    server = await asyncio.start_server(handle, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    try:
        yield port, received
    finally:
        server.close()
        await server.wait_closed()


async def test_smtp_email_sender_delivers_multipart_message_over_socket() -> None:
    async with fake_smtp_server() as (port, received):
        sender = SmtpEmailSender(
            SmtpConfig(
                host="127.0.0.1",
                port=port,
                from_address="Patas <no-reply@patas.local>",
            )
        )
        await sender.send(
            EmailMessage(
                to="bruno@example.com",
                subject="Reset your password",
                text="Open https://patas.local/reset",
                html='<p><a href="https://patas.local/reset">Reset</a></p>',
            )
        )

    assert len(received) == 1
    assert "no-reply@patas.local" in received[0].mail_from
    assert any("bruno@example.com" in rcpt for rcpt in received[0].rcpt_to)
    assert "Subject: Reset your password" in received[0].data
    assert "Open https://patas.local/reset" in received[0].data
    assert "https://patas.local/reset" in received[0].data


async def test_smtp_email_sender_wraps_smtp_rejection() -> None:
    async with fake_smtp_server(reject_rcpt=True) as (port, received):
        sender = SmtpEmailSender(
            SmtpConfig(
                host="127.0.0.1",
                port=port,
                from_address="Patas <no-reply@patas.local>",
            )
        )
        with pytest.raises(EmailDeliveryError, match="bruno@example.com"):
            await sender.send(
                EmailMessage(
                    to="bruno@example.com",
                    subject="Test",
                    text="Hello",
                )
            )

    assert received == []


async def test_smtp_email_sender_wraps_connection_failure() -> None:
    # Bind and immediately release an ephemeral port so nothing is listening.
    server = await asyncio.start_server(lambda r, w: None, "127.0.0.1", 0)
    unused_port = server.sockets[0].getsockname()[1]
    server.close()
    await server.wait_closed()

    sender = SmtpEmailSender(
        SmtpConfig(
            host="127.0.0.1",
            port=unused_port,
            from_address="Patas <no-reply@patas.local>",
            timeout_seconds=1.0,
        )
    )
    with pytest.raises(EmailDeliveryError, match="Failed to send email"):
        await sender.send(
            EmailMessage(to="bruno@example.com", subject="Test", text="Hello")
        )
