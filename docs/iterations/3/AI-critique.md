# AI Critique — Iteration 3

This is a short reflection on how AI was used, not a chronological prompt log.

## How we used AI

| Completed task | AI assistance | Team contribution and verification |
| :-- | :-- | :-- |
| Email delivery & password reset (Task #108, US-27, ADRs 0027–0028) | AI drafted the `EmailSender` strategy (`SmtpEmailSender`, `InMemoryEmailSender`, `BackendEmailSender`), the `POST /internal/emails` endpoint, pure password-reset helpers, Better Auth wiring, the AT-27 acceptance test suite, and the `/forgot-password` and `/reset-password` pages. | The team chose Mailpit for the local inbox, SMTP everywhere via `aiosmtplib` (avoiding provider SDK lock-in), routing auth emails through the single backend email service, 1-hour token TTL, session revocation on reset, and running AT-27 against a real PostgreSQL `patas_auth` schema in Vitest. The team verified every check locally and in the browser. |

## Decisions and human judgement

| Decision and context | AI input or alternatives | Team's decision and reason |
| :-- | :-- | :-- |
| Where password-reset emails are sent from (Next.js vs FastAPI) | AI initially proposed wiring email sending directly inside `patas-frontend` before #108 was built, or keeping auth SMTP config separate from the backend. | The team insisted on implementing #108 first and routing Better Auth's `sendResetPassword` callback through `patas-backend`'s `POST /internal/emails` (protected by `INTERNAL_EMAIL_SECRET`) so one place in the backend owns all SMTP/provider configuration. |

## Errors, mistakes, and corrections

| What AI got wrong | How it was caught | Correction and lesson |
| :-- | :-- | :-- |
| AI passed `sender` as the 3rd positional argument to `create_app(...)` in `test_internal_emails_endpoint.py`, missing the `publisher: LivePublisher` parameter merged on `staging`. `email_sender` stayed `None` and silently fell back to `SmtpEmailSender` hitting local Mailpit. | `test_internal_emails_sends_plain_and_html_emails` and `test_internal_emails_returns_502_when_delivery_fails` failed (`len(sender.sent) == 0` and HTTP `202` instead of `502`). | Switched `create_app(...)` calls in `test_internal_emails_endpoint.py` and `tests/conftest.py` to pass `email_sender=` as a keyword argument (commit `4dfda5c`). Optional test-seam parameters on `create_app` should always be passed by keyword. |
| AI generated `LoginPage` and `ResetPasswordPage` as `async` components awaiting `searchParams` outside `<Suspense>`, which breaks prerendering under Next.js 16 Cache Components. | `pnpm run build` (`next build`) failed on `/login` with `blocking-prerender-dynamic`. | Moved `await searchParams` into `ResetBanner` and `ResetPasswordContent` sub-components rendered inside `<Suspense>` boundaries. Always validate Next.js UI changes with a full production `next build`, not just `lint`, `typecheck`, and `vitest`. |
