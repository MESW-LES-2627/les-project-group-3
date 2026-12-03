# ADR 0037: Read-only review of reported listings, requests, and conversations

> **Superseded in part by [0038-admin-listing-removal](0038-admin-listing-removal.md):**
> moderation actions were deferred when this review interface was introduced;
> listing removal and dismissal of listing reports are now covered by ADR 0038.

| | |
| :-- | :-- |
| **Status** | Accepted |
| **Date** | 2026-12-03 |
| **Scope** | Admin report review (AT-30); moderation actions later added by ADR 0038 |
| **Related** | [0036-reporting](0036-reporting.md), [0031-granting-platform-admin](0031-granting-platform-admin.md), [0029-chat](0029-chat.md), [0030-chat-files](0030-chat-files.md) |

## Context

ADR 0036 introduced reports for listings, requests and conversations, but no
authorized review interface. ADR 0031 established
`patas.users.is_platform_admin` as the authoritative admin flag.

## Decisions

1. **Use a dedicated, read-only admin API.** Add
   `/admin/reports/listings`, `/admin/reports/requests` and
   `/admin/reports/messages`, each with list and detail routes. Attachments are
   served by a dedicated route. No moderation action or status-changing route is
   added.
2. **Authorize from the database-backed admin flag.** `require_platform_admin`
   uses `get_current_user` and `User.is_platform_admin`. Invalid or missing
   credentials return `401`; regular users return `403`.
3. **Keep target categories separate.** Listings join `reported_animal_id`,
   requests join `reported_request_id`, and conversations join
   `reported_conversation_id`. A request and conversation may refer to the same
   adoption application, but the target column always determines its category.
4. **Review only pending reports, oldest first.** Filter to `status = 'pending'`
   and order by `created_at`, then `id`, ascending.
5. **Expose only moderation context.** Listing detail includes name, care notes,
   details and photos. Request detail includes notes, animal name and application
   status. Conversation detail includes the complete ordered history. Reporter
   email, applicant profile snapshots and `file_key` are excluded.
6. **Scope attachment access.** The attachment route requires a platform admin
   and verifies that the message belongs to the conversation referenced by the
   report. A mismatch is `404`. It uses private `no-store` and `nosniff`
   headers; the participant file endpoint is unchanged.
7. **Verify admin status in both navigation and page access.** The header obtains
   `is_platform_admin` through `GET /me`; only admins see Reports. The page also
   verifies the backend result and shows unauthorized state for regular users
   instead of report data.
8. **Provide a three-tab list/detail page.** Listings, requests and messages
   support loading, empty, error and unauthorized states. Selecting a report is
   read-only.

## Alternatives considered

* Reusing submission routes would mix moderation authorization with user-facing
  behavior, so separate admin routes are clearer.
* Inferring category from application state would be ambiguous, especially for
  requests that later contain conversations.
* Keeping `file_key` or bytes in report responses would leak storage details or
  duplicate private payloads.
* Resolving, dismissing or removing reports now would require business decisions
  intentionally deferred to later moderation work.

## Consequences

* (+) Admin review uses server-authoritative authorization and requires no schema
  migration.
* (+) Each report category keeps distinct, privacy-limited read models.
* (+) Conversation history remains reviewable after a request ends.
* (-) Moderators cannot act on reports yet; AT-31 remains separate.
* (-) Detail and attachment reads require explicit authenticated handling in the
  frontend.
