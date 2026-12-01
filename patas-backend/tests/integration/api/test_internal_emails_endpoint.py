from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from token_issuer import AUDIENCE, ISSUER, TokenIssuer

from patas_backend.auth.keys import StaticJwksKeyProvider
from patas_backend.config import Settings
from patas_backend.main import create_app
from patas_backend.services.email import (
    EmailDeliveryError,
    EmailMessage,
    EmailSender,
    InMemoryEmailSender,
)

SECRET = "test-internal-email-secret"


class _FailingEmailSender(EmailSender):
    async def send(self, message: EmailMessage) -> None:
        raise EmailDeliveryError("smtp unavailable")


@asynccontextmanager
async def _internal_client(
    migrated_database_url: str,
    issuer: TokenIssuer,
    *,
    secret: str,
    sender: EmailSender,
) -> AsyncIterator[httpx.AsyncClient]:
    settings = Settings(
        database_url=migrated_database_url,
        jwt_issuer=ISSUER,
        jwt_audience=AUDIENCE,
        internal_email_secret=secret,
    )
    app = create_app(
        settings=settings,
        key_provider=StaticJwksKeyProvider(issuer.jwks()),
        email_sender=sender,
    )
    client = httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://testserver"
    )
    try:
        yield client
    finally:
        await client.aclose()
        await app.state.engine.dispose()


async def test_internal_emails_returns_503_when_secret_not_configured(
    migrated_database_url: str, issuer: TokenIssuer
) -> None:
    sender = InMemoryEmailSender()
    async with _internal_client(
        migrated_database_url, issuer, secret="", sender=sender
    ) as client:
        response = await client.post(
            "/internal/emails",
            headers={"X-Internal-Email-Secret": "anything"},
            json={
                "to": "bruno@example.com",
                "subject": "Reset your Patas password",
                "text": "Open https://patas.local/reset",
            },
        )

    assert response.status_code == 503
    assert sender.sent == ()


async def test_internal_emails_rejects_missing_or_wrong_secret(
    migrated_database_url: str, issuer: TokenIssuer
) -> None:
    sender = InMemoryEmailSender()
    payload = {
        "to": "bruno@example.com",
        "subject": "Reset your Patas password",
        "text": "Open https://patas.local/reset",
    }
    async with _internal_client(
        migrated_database_url, issuer, secret=SECRET, sender=sender
    ) as client:
        missing = await client.post("/internal/emails", json=payload)
        wrong = await client.post(
            "/internal/emails",
            headers={"X-Internal-Email-Secret": "wrong-secret"},
            json=payload,
        )

    assert missing.status_code == 401
    assert wrong.status_code == 401
    assert sender.sent == ()


async def test_internal_emails_rejects_invalid_email_payload(
    migrated_database_url: str, issuer: TokenIssuer
) -> None:
    sender = InMemoryEmailSender()
    async with _internal_client(
        migrated_database_url, issuer, secret=SECRET, sender=sender
    ) as client:
        response = await client.post(
            "/internal/emails",
            headers={"X-Internal-Email-Secret": SECRET},
            json={
                "to": "not-an-email",
                "subject": "Reset",
                "text": "Body",
            },
        )

    assert response.status_code == 422
    assert sender.sent == ()


async def test_internal_emails_sends_plain_and_html_emails(
    migrated_database_url: str, issuer: TokenIssuer
) -> None:
    sender = InMemoryEmailSender()
    async with _internal_client(
        migrated_database_url, issuer, secret=SECRET, sender=sender
    ) as client:
        response = await client.post(
            "/internal/emails",
            headers={"X-Internal-Email-Secret": SECRET},
            json={
                "to": "bruno@example.com",
                "subject": "Reset your Patas password",
                "text": "Open https://patas.local/reset",
                "html": '<p><a href="https://patas.local/reset">Reset</a></p>',
            },
        )

    assert response.status_code == 202
    assert response.json() == {"status": "sent"}
    assert len(sender.sent) == 1
    assert sender.sent[0].to == "bruno@example.com"
    assert sender.sent[0].subject == "Reset your Patas password"
    assert sender.sent[0].html is not None


async def test_internal_emails_returns_502_when_delivery_fails(
    migrated_database_url: str, issuer: TokenIssuer
) -> None:
    async with _internal_client(
        migrated_database_url,
        issuer,
        secret=SECRET,
        sender=_FailingEmailSender(),
    ) as client:
        response = await client.post(
            "/internal/emails",
            headers={"X-Internal-Email-Secret": SECRET},
            json={
                "to": "bruno@example.com",
                "subject": "Reset your Patas password",
                "text": "Open https://patas.local/reset",
            },
        )

    assert response.status_code == 502
