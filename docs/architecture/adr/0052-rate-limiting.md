# 0052. Rate Limiting Public and Abuse-Prone Endpoints

- **Status:** Accepted
- **Date:** 2026-12-17
- **Issue:** #110 (Limit requests to public endpoints)
- **Related ADRs:** [0001-authentication.md](0001-authentication.md), [0024-usernames.md](0024-usernames.md), [0026-matchmaker-swiping.md](0026-matchmaker-swiping.md), [0028-password-reset.md](0028-password-reset.md), [0036-reporting.md](0036-reporting.md)

## Context

Four endpoints can be abused if a single client floods them:

1. **Username availability check** (`GET /usernames/{username}`) — unauthenticated; vulnerable to automated username enumeration.
2. **Matchmaker swipe feed** (`GET /me/matchmaker/swipes/feed`) — runs compatibility scoring across available animals; vulnerable to scraping or tight reload loops.
3. **Reporting** (`POST /reports`) — writes to the moderation queue; vulnerable to report spam.
4. **Password reset request** (`POST /api/auth/request-password-reset`) — unauthenticated and triggers outbound SMTP mail; vulnerable to email-bombing.

Limits must be configurable rather than hard-coded, return a clear `429 Too Many Requests` response that the frontend displays, and be verifiable in automated tests (refusal and recovery) without sleeping.

## Decision

### 1. Chosen Limits and Client Keying

| Endpoint | Owner | Client key | Default limit | Configuration |
|---|---|---|---|---|
| `GET /usernames/{username}` | FastAPI | Client IP (`X-Forwarded-For` forwarded by Next.js, fallback `request.client.host`) | **30 / 60s** | `PATAS_RATE_LIMIT_USERNAME_MAX`, `PATAS_RATE_LIMIT_USERNAME_WINDOW_SECONDS` |
| `GET /me/matchmaker/swipes/feed` | FastAPI | Authenticated `user.id` | **30 / 60s** | `PATAS_RATE_LIMIT_MATCHMAKER_FEED_MAX`, `PATAS_RATE_LIMIT_MATCHMAKER_FEED_WINDOW_SECONDS` |
| `POST /reports` | FastAPI | Authenticated `user.id` | **5 / 300s** | `PATAS_RATE_LIMIT_REPORTS_MAX`, `PATAS_RATE_LIMIT_REPORTS_WINDOW_SECONDS` |
| `POST /api/auth/request-password-reset` | Better Auth (Next.js) | Client IP (Better Auth built-in) | **3 / 900s** | `PASSWORD_RESET_RATE_LIMIT_MAX`, `PASSWORD_RESET_RATE_LIMIT_WINDOW_SECONDS` |

**Rationale:**
- **Username check (30/min):** accommodates interactive typing/retrying during sign-up while capping automated enumeration.
- **Matchmaker feed (30/min):** comfortably covers normal swiping and tab reloads while protecting the compatibility-scoring query.
- **Reporting (5 / 5 min):** lets a user report multiple genuine issues in one session while preventing moderation-queue flooding.
- **Password reset (3 / 15 min):** allows a couple of retries for typos or delayed email delivery while blocking SMTP abuse.

### 2. Implementation

- **Backend (`patas-backend/src/patas_backend/services/rate_limit.py`):** In-memory sliding-window `RateLimiter` with an injectable `clock` (`time.monotonic` in production, fake clock in tests). Over-limit calls raise `HTTP 429` with `{"code": "rate_limited", "message": "Too many requests. Please try again later."}` and a `Retry-After` header.
- **Server-to-server IP forwarding (`patas-frontend/src/lib/username-api.ts`):** Because Next.js calls FastAPI server-side, `isUsernameAvailable` forwards the incoming `x-forwarded-for` / `x-real-ip` header so FastAPI buckets by end-user IP rather than the Next.js server IP.
- **Better Auth (`patas-frontend/src/lib/auth.ts`):** Uses Better Auth's built-in `rateLimit` (`storage: "memory"`, `customRules["/request-password-reset"]`) configured via `passwordResetRateLimitFromEnv()`.
- **Frontend `429` UX:** `isUsernameAvailable`, `getSwipeFeed`, `submitReport`, and `ForgotPasswordForm` all map HTTP `429` to clear user-facing "too many requests" messages instead of generic error text.

## Alternatives Considered

- **Redis / PostgreSQL-backed rate limiting:** Survives restarts and works across multiple replicas, but adds infrastructure or database write load on every public request. Patas currently runs a single backend and frontend instance; the `RateLimiter` abstraction can be swapped to Redis later without changing route signatures.
- **Third-party middleware (`slowapi`):** Adds a new dependency and relies on wall-clock timers that are harder to drive deterministically in pytest. A ~80-line sliding-window class with an injectable clock requires zero new dependencies and makes refusal/recovery tests instant and deterministic.
- **IP-only keying for all endpoints:** Would collapse authenticated users behind shared networks (university Wi-Fi, NAT) or Next.js server-to-server calls into a single bucket. Keying authenticated routes by `user.id` avoids collateral throttling.

## Consequences

- **Zero new dependencies** on both backend and frontend.
- **Single-instance memory:** Counters reset on process restart and are not shared across horizontal replicas. If Patas scales to multiple instances, replace the in-memory `RateLimiter` / Better Auth `storage: "memory"` with a shared Redis store.
- **Proxy header trust:** `client_ip` trusts the first entry of `X-Forwarded-For`, which is appropriate behind Render/Vercel proxies and our server-side Next.js calls; if exposed directly to the internet without a stripping reverse proxy, clients could spoof that header.

## Verification

- `patas-backend/tests/unit/test_rate_limiter.py`: sliding-window refusal, `Retry-After`, recovery after clock advance, client/scope isolation, and IP header resolution.
- `patas-backend/tests/integration/test_rate_limiting.py`: HTTP `429` refusal and post-window recovery for `/usernames/{username}`, `/me/matchmaker/swipes/feed`, and `POST /reports` with custom `Settings` limits and a fake clock.
- `patas-frontend/tests/unit/lib/rate-limit.test.ts`: env-var parsing and `429` mapping for username check, Matchmaker feed, and reporting.
