"""Send a one-off test email using the configured SMTP settings.

Usage (local Mailpit running on localhost:1025):
    uv run python scripts/send_test_email.py bruno@example.com

Usage (staging SMTP env vars set):
    SMTP_HOST=smtp-relay.brevo.com SMTP_PORT=587 SMTP_START_TLS=true \
    SMTP_USERNAME=... SMTP_PASSWORD=... SMTP_FROM="Patas <you@example.com>" \
    uv run python scripts/send_test_email.py real-recipient@example.com
"""

import asyncio
import sys

from patas_backend.config import Settings
from patas_backend.services.email import EmailMessage, build_email_sender


async def main(recipient: str) -> None:
    sender = build_email_sender(Settings())
    await sender.send(
        EmailMessage(
            to=recipient,
            subject="Patas email check",
            text="This is a test email from the Patas backend.",
            html="<p>This is a test email from the <strong>Patas</strong> backend.</p>",
        )
    )
    print(
        f"Sent test email to {recipient} via {sender.config.host}:{sender.config.port}"
    )


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: uv run python scripts/send_test_email.py <email>")
    asyncio.run(main(sys.argv[1]))
