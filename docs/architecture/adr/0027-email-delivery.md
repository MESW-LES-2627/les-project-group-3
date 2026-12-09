# ADR 0027: Backend email delivery via SMTP and local Mailpit inbox

| | |
| :-- | :-- |
| **Status** | Accepted |
| **Date** | 2026-11-28 |
| **Scope** | Task #108 (Send emails) |
| **Related** | [0022-staging-deployment](0022-staging-deployment.md), US-27 (#119), [0042-emails-about-my-requests](0042-emails-about-my-requests.md) |

## Context

Upcoming features—starting with password reset (US-27) and transactional
notifications—need to send emails. Locally, developers must be able to inspect
every outbound email without sending real mail; on staging (Render), emails must
reach real addresses configured via environment variables; and automated tests
must verify sent emails without running an external mail server.

## Decisions

1. **One backend email service (`patas_backend.services.email`).** Callers build
   an `EmailMessage` value object (`to`, `subject`, `text`, optional `html`) and
   pass it to an `EmailSender` interface wired once onto `app.state.email_sender`
   in `create_app`.
2. **SMTP everywhere (`SmtpEmailSender` via `aiosmtplib`).** The same adapter
   talks to local Mailpit (unauthenticated plain SMTP on port 1025) and to any
   staging/production SMTP relay over port 587 (STARTTLS) or 465 (TLS) via
   `SMTP_*` environment variables. This avoids vendor SDK lock-in and keeps
   provider swaps as configuration-only changes.
3. **Local inbox via Mailpit (`axllent/mailpit`).** Added to both root
   `docker-compose.yml` and `patas-backend/docker-compose.yml`, exposing SMTP on
   `1025` and the web inbox UI on `http://localhost:8025`.
4. **Staging provider: Brevo SMTP relay (swappable).** Render blocks outbound
   port 25, so staging uses `smtp-relay.brevo.com` on port `587` with
   `SMTP_START_TLS=true`. Brevo's free tier permits verifying a single sender
   address without owning a custom domain, and any other SMTP provider works by
   changing only environment variables.
5. **Testability without a mail server (`InMemoryEmailSender`).** `create_app`
   accepts an `email_sender` seam (mirroring `key_provider`). `tests/conftest.py`
   wires `InMemoryEmailSender` by default so integration and acceptance tests can
   assert on `email_sender.sent` directly. `SmtpEmailSender` itself is verified
   against an in-process `asyncio` TCP SMTP server in integration tests.

## Alternatives not taken

* **Provider HTTP SDK (e.g., Resend SDK) + separate local adapter:** Adds a
  vendor dependency and two runtime code paths; Resend also requires a verified
  custom domain to deliver to arbitrary addresses.
* **MailHog for local inbox:** Unmaintained since 2020 and lacks native ARM64
  images.

## Consequences

* (+) Zero vendor lock-in; switching SMTP relays requires only env var changes.
* (+) One place in `patas-backend` owns email formatting, validation, and
  delivery; `EmailDeliveryError` insulates callers from transport errors.
* (+) Every test gets an isolated `InMemoryEmailSender` by default.
* (−) Auth flows owned by Better Auth (Next.js) will call an internal backend
  endpoint in US-27 so all platform emails stay routed through this single place.
* The backend's own emails about requests (US-33) use the same `EmailSender`,
  sent in the background after the commit: see ADR 0042.
