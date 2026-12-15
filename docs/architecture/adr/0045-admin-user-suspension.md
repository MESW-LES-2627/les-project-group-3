# ADR 0045: Administrator suspension of users

| | |
| :-- | :-- |
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Scope** | Admin user suspension (US-36, AT-32) |
| **Related** | [0001-authentication](0001-authentication.md), [0031-granting-platform-admin](0031-granting-platform-admin.md), [0038-admin-listing-removal](0038-admin-listing-removal.md), [0042-admin-request-and-conversation-moderation](0042-admin-request-and-conversation-moderation.md), [0042-admin-user-report-counts](0042-admin-user-report-counts.md) |

## Context

Platform administrators reviewing pending listing, request, and conversation reports need to suspend users who break the rules so they can no longer log in, use existing sessions/JWTs, keep animals visible in the catalog, or keep open adoption requests active—while preserving their animals and historical requests for auditability and for other participants.

## Decisions

1. **Suspension flag on `patas.users` (`migration 0024`):**
   - `patas.users` gains `is_suspended BOOLEAN NOT NULL DEFAULT false`.
   - `User.suspend()` enforces domain invariants: platform administrators cannot be suspended (`CannotSuspendAdmin`) and already-suspended users cannot be suspended twice (`UserAlreadySuspended`), both mapped to `409 Conflict`.
2. **Blocking both existing JWTs and future logins:**
   - **FastAPI (`get_current_user`):** Every authenticated endpoint reads `patas.users` on each request; if `stored.is_suspended` is `True`, the request is immediately rejected with `403 Forbidden` (`"Account suspended"`), invalidating all existing JWTs without waiting for expiration.
   - **Better-Auth (`createAuth`):** `databaseHooks.session.create.before` invokes an injectable `isUserSuspended(userId)` check (which queries `patas.users.is_suspended` in production) and throws `APIError("FORBIDDEN", { message: "This account has been suspended." })`, blocking future sign-ins while keeping isolated `patas_auth`-only tests independent of the `patas` schema.
3. **Hiding animals by reusing `users.is_suspended`:**
   - No duplicate suspension flag is added to `patas.animals`. `AnimalRepository` already joins `patas.users` on every query and now projects `u.is_suspended AS owner_is_suspended` onto `Animal`, while public catalog, Matchmaker, saved-animal, and report-eligibility queries filter `AND NOT u.is_suspended`.
   - `Animal.is_published` and `Animal.ensure_open_to_requests()` treat `owner_is_suspended` as hidden/unavailable, keeping each animal's own `adoption_status` and `is_removed_by_admin` intact and never deleting rows.
4. **Atomic moderation endpoint (`POST /admin/users/{user_id}/suspend`):**
   - Protected by `require_platform_admin` (`403` for non-admins, `404` if user not found, `409` if admin or already suspended).
   - In a single transaction: sets `users.is_suspended = true`, closes all `open` adoption applications where the user is either `applicant_id` or `owner_id` (leaving `accepted` and historical applications intact and visible to the other participant), resolves all active (`pending` or `under_review`) reports targeting that user across listings, requests, and conversations, and dispatches the resulting domain events.
5. **Admin dashboard controls (`/admin/reports`):**
   - All three tabs (`Listings`, `Requests`, `Messages`) expose a **Suspend user** button with confirmation dialog next to the listing/request removal action.
   - An accessible tooltip (`role="tooltip"`) on the moderation history panel explains the difference between `Resolved` and `Dismissed` reports.

## Consequences

* (+) Single source of truth (`patas.users.is_suspended`) eliminates drift between user suspension and animal visibility.
* (+) Existing JWTs are rejected immediately on every backend call and future logins are blocked in Better-Auth.
* (+) Other participants keep full access to their historical and accepted requests with the suspended user.
* (-) Restoring a suspended user is out of scope and would require a dedicated future admin workflow.
