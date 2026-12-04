# ADR 0028: Password reset with Better Auth and backend email dispatch

| | |
| :-- | :-- |
| **Status** | Accepted |
| **Date** | 2026-11-29 |
| **Scope** | US-27 (#119), AT-27 (#133) |
| **Related** | [0001-authentication](0001-authentication.md), [0018-test-layout](0018-test-layout.md), [0027-email-delivery](0027-email-delivery.md) |

## Context

Registered users need to reset a forgotten password via a single-use, expiring
email link. Per ADR 0001, Better Auth (`patas-frontend`) owns credentials,
password hashes, and sessions in `patas_auth`; FastAPI never sees passwords.
Per ADR 0027 (#108), one service in `patas-backend` owns all outbound email
delivery.

## Decisions

1. **Better Auth owns the password reset lifecycle.** `emailAndPassword.sendResetPassword`
   issues single-use tokens stored in `patas_auth.verification`, valid for 1 hour
   (`resetPasswordTokenExpiresIn: 3600`). Completing a reset revokes all active
   sessions for that account (`revokeSessionsOnPasswordReset: true`).
2. **All emails route through `patas-backend`.** FastAPI exposes
   `POST /internal/emails` authenticated by a shared secret header
   (`X-Internal-Email-Secret`, checked with `hmac.compare_digest` and failing
   closed with `503` if unset). `patas-frontend/src/lib/email-sender.ts`
   defines an `EmailSender` port with `BackendEmailSender` (runtime) and
   `InMemoryEmailSender` (tests).
3. **Anti-enumeration and serverless reliability.** Requesting a reset returns
   the exact same confirmation whether or not an account exists. `deliverEmail`
   awaits `sender.send(...)` inside a `try/catch` (logging failures without
   failing the HTTP request) so Vercel serverless functions do not terminate
   before the request reaches Render, while still preventing transport errors
   from revealing account existence.
4. **Testable auth factory (`createAuth`).** `patas-frontend/src/lib/auth.ts`
   exports `createAuth({ database, baseURL, secret, emailSender, extraPlugins })`
   so acceptance tests drive Better Auth's real HTTP handler against a real
   PostgreSQL `patas_auth` schema without Next.js request globals.
5. **Frontend acceptance tests live in `patas-frontend/tests/acceptance/`.**
   `test_at_27_reset_a_forgotten_password.test.ts` runs under Vitest against
   PostgreSQL in `frontend-qa` CI (mirroring `backend-qa`).

## Consequences

* (+) FastAPI never handles passwords while still remaining the single owner of
  outbound SMTP/provider configuration.
* (+) Deterministic acceptance coverage for token reuse, expiration, session
  revocation, and anti-enumeration against real PostgreSQL.
* (+) Pure validation, URL-parsing, email-building, and error-mapping rules live
  in `src/lib/password-reset.ts` with full unit test coverage.
* (−) Deployment requires sharing `INTERNAL_EMAIL_SECRET` between Render
  (backend) and Vercel (frontend).
* (−) `frontend-qa` in CI now starts a PostgreSQL service container.
