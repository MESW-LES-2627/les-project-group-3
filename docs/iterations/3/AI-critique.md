# AI Critique — Iteration 3

This is a short reflection on how AI was used, not a chronological prompt log.

## How we used AI

| Completed task | AI assistance | Team contribution and verification |
| :-- | :-- | :-- |
| Email delivery & password reset (Task #108, US-27, ADRs 0027–0028) | AI drafted the `EmailSender` strategy (`SmtpEmailSender`, `InMemoryEmailSender`, `BackendEmailSender`), the `POST /internal/emails` endpoint, pure password-reset helpers, Better Auth wiring, the AT-27 acceptance test suite, and the `/forgot-password` and `/reset-password` pages. | The team chose Mailpit for the local inbox, SMTP everywhere via `aiosmtplib` (avoiding provider SDK lock-in), routing auth emails through the single backend email service, 1-hour token TTL, session revocation on reset, and running AT-27 against a real PostgreSQL `patas_auth` schema in Vitest. The team verified every check locally and in the browser. |
| Moderation panel (US-34, US-35 and US-37) | AI helped structure the moderation UI and draft components for report categories, report details, loading and unauthorized states, and administrator actions. | The team designed and reviewed the moderation workflow, report targets and privacy boundaries, and decided how listing removal and report dismissal should work. |

## Decisions and human judgement

| Decision and context | AI input or alternatives | Team's decision and reason |
| :-- | :-- | :-- |
| Where password-reset emails are sent from (Next.js vs FastAPI) | AI initially proposed wiring email sending directly inside `patas-frontend` before #108 was built, or keeping auth SMTP config separate from the backend. | The team insisted on implementing #108 first and routing Better Auth's `sendResetPassword` callback through `patas-backend`'s `POST /internal/emails` (protected by `INTERNAL_EMAIL_SECRET`) so one place in the backend owns all SMTP/provider configuration. |
| Moderation business logic and what this iteration implements | AI proposed implementation structures and UI patterns, but did not define the platform rules. | The team designed the entire implemented moderation business logic: what can be reported, how reports are categorized and reviewed, which information an administrator can see, when duplicate reports are refused, and how listing removal and dismissal behave. The team reviewed these rules against the moderation stories and ADRs before implementation. |

## Errors, mistakes, and corrections

| What AI got wrong | How it was caught | Correction and lesson |
| :-- | :-- | :-- |
| AI passed `sender` as the 3rd positional argument to `create_app(...)` in `test_internal_emails_endpoint.py`, missing the `publisher: LivePublisher` parameter merged on `staging`. `email_sender` stayed `None` and silently fell back to `SmtpEmailSender` hitting local Mailpit. | `test_internal_emails_sends_plain_and_html_emails` and `test_internal_emails_returns_502_when_delivery_fails` failed (`len(sender.sent) == 0` and HTTP `202` instead of `502`). | Switched `create_app(...)` calls in `test_internal_emails_endpoint.py` and `tests/conftest.py` to pass `email_sender=` as a keyword argument (commit `4dfda5c`). Optional test-seam parameters on `create_app` should always be passed by keyword. |
| AI generated `LoginPage` and `ResetPasswordPage` as `async` components awaiting `searchParams` outside `<Suspense>`, which breaks prerendering under Next.js 16 Cache Components. | `pnpm run build` (`next build`) failed on `/login` with `blocking-prerender-dynamic`. | Moved `await searchParams` into `ResetBanner` and `ResetPasswordContent` sub-components rendered inside `<Suspense>` boundaries. Always validate Next.js UI changes with a full production `next build`, not just `lint`, `typecheck`, and `vitest`. |
| AI missed the swipe-card tap interaction and lost a card tap immediately after a swipe. | The team reported the interaction during feature review before it was committed. | Adjusted the card interaction handling so a normal tap remains distinct from a swipe. |
| AI omitted the district field from the visitor and saved-profile documentation and behavior. | The team caught the inconsistency during district feature review. | Updated ADR 0009 and the district implementation so the saved profile and Matchmaker quiz remain consistent. |
| AI kept visitor quiz answers after logout and showed a "saved" state even though visitors do not persist their answers. | The team noticed the mismatch between the logout behavior and the visitor quiz UI. | Cleared the visitor answers on logout and changed the UI to describe session-only answers accurately. |
| AI added header links that worked at desktop width but caused horizontal scrolling on phones. | The team reviewed the mobile layout after adding the visitor Matchmaker and notification links. | Kept the links responsive, used a bell-only notification presentation below 640 px, and wrapped or resized header content so narrow screens do not scroll sideways. |
| AI did not test the owner sending a chat message and did not update ADR 0019 to cover the new request event. | The team checked the chat acceptance coverage and the adoption ADR before committing. | Added owner chat-message coverage and documented the request event in the adoption/request architecture notes. |

## Linked change

Link one completed change that illustrates the account above (for example, a
pull request or commit). Briefly identify the AI contribution and the human
review, decision, or correction visible in that change.

- Change link: [PR #164 - Remove a listing as an administrator](https://github.com/MESW-LES-2627/les-project-group-3/pull/164)
- What it demonstrates: AI helped draft the listing-removal and report-dismissal implementation and acceptance coverage. The team defined the moderation rules and reviewed the implementation against ADR 0038.

## What worked well and what we will change

AI was useful for producing initial vertical slices quickly: email-sender and
password-reset structures, Next.js pages and UI mockups and first drafts.
The adr system is working very well in maintaining consistency throught the implmenetation, and keeping every member and their AI usage informed on other teams members' design and implementation details.
We noticed that as different models have different capacities, some implementations that one model could do easily were a struggle for another one, so trying to pick the best model for the task at hand is a very important decision.