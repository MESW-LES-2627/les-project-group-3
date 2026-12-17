# ADR 0046: Administrator suspension of users

| | |
| :-- | :-- |
| **Status** | Accepted |
| **Date** | 2026-12-16 |
| **Scope** | Admin user suspension (US-36, AT-32) |
| **Related** | [0001-authentication](0001-authentication.md), [0031-granting-platform-admin](0031-granting-platform-admin.md), [0038-admin-listing-removal](0038-admin-listing-removal.md), [0042-admin-request-and-conversation-moderation](0042-admin-request-and-conversation-moderation.md), [0042-admin-user-report-counts](0042-admin-user-report-counts.md), [0045-notifications-when-a-request-ends](0045-notifications-when-a-request-ends.md), [0047-request-timeline](0047-request-timeline.md) |

## Context

Platform administrators reviewing pending listing, request, and conversation reports need to suspend users who break the rules so they can no longer log in, use existing sessions/JWTs, keep animals visible in the catalog, or keep active adoption requests open, while preserving their animals and historical requests for auditability and for other participants.

## Decisions

1. **Suspension flag and `accepted_at` constraint (`migration 0025`, revising `0024`):**
   - `patas.users` gains `is_suspended BOOLEAN NOT NULL DEFAULT false`.
   - `adoption_applications_accepted_at_status_check` is relaxed so `status = 'closed'` may retain `accepted_at IS NOT NULL` when an accepted application is closed by user suspension, preserving read-only conversation history for the other participant.
   - `User.suspend()` enforces domain invariants: platform administrators cannot be suspended (`CannotSuspendAdmin`) and already-suspended users cannot be suspended twice (`UserAlreadySuspended`), both mapped to `409 Conflict`. On success, `User.suspend()` records a `UserSuspended` domain event.
2. **Blocking existing JWTs, existing Better-Auth sessions, and future logins:**
   - **FastAPI (`get_current_user`):** Every authenticated endpoint reads `patas.users` on each request; if `stored.is_suspended` is `True`, the request is immediately rejected with `403 Forbidden` (`"Account suspended"`), invalidating all existing JWTs without waiting for expiration.
   - **Better-Auth (`createAuth`):** `databaseHooks.session.create.before` invokes an injectable `isUserSuspended(userId)` check (which queries `patas.users.is_suspended` in production) and throws `APIError("FORBIDDEN", { message: "This account has been suspended." })`, blocking future sign-ins while keeping isolated `patas_auth`-only tests independent of the `patas` schema. `hooks.after` rejects existing `/get-session` and `/token` lookups for suspended users by clearing the session cookie and returning `null`.
3. **Hiding animals by reusing `users.is_suspended`:**
   - No duplicate suspension flag is added to `patas.animals`. `AnimalRepository` already joins `patas.users` on every query and projects `u.is_suspended AS owner_is_suspended` onto `Animal`, while public catalog, Matchmaker, saved-animal, and report-eligibility queries filter `AND NOT u.is_suspended`.
   - `Animal.is_published` and `Animal.ensure_open_to_requests()` treat `owner_is_suspended` as hidden/unavailable, keeping each animal's own `adoption_status` and `is_removed_by_admin` intact and never deleting rows.
4. **Atomic moderation endpoint (`POST /admin/users/{user_id}/suspend`), accepted requests, and lock ordering:**
   - Protected by `require_platform_admin` (`403` for non-admins, `404` if user not found, `409` if admin or already suspended).
   - **Both `open` and `accepted` requests are closed:** `AdoptionApplication.close()` is permitted in both `OpenState` and `AcceptedState`, emitting `ApplicationClosed(was_accepted=...)`. The `release_animal` adoption handler subscribes to `ApplicationClosed` and releases any reserved animal back to `available`:
     - If the suspended user is the **applicant** of an accepted request, the request becomes `closed` and the owner's animal is automatically released back to `available` instead of staying stuck as `reserved`.
     - If the suspended user is the **owner** of an accepted request, the request becomes `closed` (ending the conversation so the applicant is not left messaging a suspended account, and closing shared files), while the suspended owner's animal stays hidden from the catalog because `users.is_suspended` is `true`.
     - In both cases, closed requests and prior conversation messages stay visible (read-only) to the other participant.
     - Each request is closed with the reason `"A participant's account was suspended"`, which the request timeline shows (ADR 0047).
   - All active (`pending` or `under_review`) reports targeting the suspended user across listings, requests, and conversations are resolved in the same transaction.
   - **Deadlock-free lock order (`users -> animals -> adoption_applications`):** `suspend_user` locks the target user (`FOR UPDATE`), locks all affected animals in deterministic `ORDER BY id` (`FOR UPDATE`), and then locks active applications (`FOR UPDATE`). `AdoptionService.request_to_adopt` locks the animal's owner and the applicant (`ORDER BY id FOR SHARE`) before locking the animal (`FOR UPDATE OF a`), closing the concurrency race where an in-flight request could slip in as `open` beside a concurrent suspension without risking AB-BA deadlocks with `suspend_user`.
5. **Account suspension email notification:**
   - `NotificationEmailer.user_suspended` is registered on `EventDispatcher` as an after-commit observer of `UserSuspended`. Once the suspension transaction commits, it enqueues `AccountSuspendedEmail` on `EmailQueue` so the suspended user is notified by email without delaying the HTTP response or rolling back the suspension if SMTP fails.
6. **Admin dashboard controls (`/admin/reports`):**
   - All three tabs (`Listings`, `Requests`, `Messages`) expose a **Suspend user** button with a confirmation dialog (stating that open and accepted requests will be closed) next to the listing/request removal action.
   - An accessible tooltip (`role="tooltip"`) on the moderation history panel explains the difference between `Resolved` and `Dismissed` reports.

## Consequences

* (+) Single source of truth (`patas.users.is_suspended`) eliminates drift between user suspension and animal visibility.
* (+) Existing JWTs and Better-Auth sessions are rejected immediately and future logins are blocked.
* (+) Closing accepted requests prevents owner animals from being stuck as `reserved` and stops applicants from messaging a suspended owner, while preserving historical requests and read-only conversations.
* (+) Consistent `users -> animals -> adoption_applications` locking closes the request-submission race without introducing deadlocks.
* (+) Suspended users receive an email explaining that their account was suspended.
* (-) Restoring a suspended user is out of scope and would require a dedicated future admin workflow.
