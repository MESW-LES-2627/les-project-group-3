# ADR 0048: Moderation outcome notifications and blocked item visibility

| | |
| :-- | :-- |
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Scope** | Moderation outcome notifications (US-44, #173) |
| **Related** | [0035-notifications](0035-notifications.md), [0038-admin-listing-removal](0038-admin-listing-removal.md), [0041-live-notifications](0041-live-notifications.md), [0042-admin-request-and-conversation-moderation](0042-admin-request-and-conversation-moderation.md), [0045-notifications-when-a-request-ends](0045-notifications-when-a-request-ends.md), [0046-admin-user-suspension](0046-admin-user-suspension.md) |

## Context

Administrators can dismiss reports, remove reported listings, remove reported requests/conversations, and suspend users. While user suspension already emails the suspended user (ADR 0046), reporters were not notified when their reports were handled, listing owners were not notified when an administrator removed their listing, and creators of removed requests could not see the administrator's removal reason directly on their request cards or request page. Furthermore, moderation notifications must never reveal who filed a report to the reported person.

## Decisions

1. **Extend `patas.notifications` with nullable target foreign keys (`migration 0027`):**
   - Appends `report_resolved`, `report_dismissed`, `listing_removed`, and `request_removed` to `patas.notification_kind`.
   - Makes `application_id` nullable and adds nullable `animal_id` (`REFERENCES patas.animals(id) ON DELETE CASCADE`) and `report_id` (`REFERENCES patas.reports(id) ON DELETE CASCADE`).
   - Enforces target integrity with `notifications_target_for_kind_check` in Postgres and matching domain invariants in `Notification.__post_init__`.
   - Reuses the single `NotificationRepository`, `NotificationService`, `LiveAnnouncer`, and `/notifications` inbox rather than creating a second notifications table.
2. **Privacy by construction in `NotificationRepository`:**
   - `_VIEW` uses `LEFT JOIN`s to resolve `animal_name` and `report_target` (`listing`, `request`, or `conversation`) at read time so names stay current.
   - For all four moderation kinds, `other_name` and `other_username` are projected as `NULL`, making it structurally impossible for the notifications API or live Ably notices to expose a reporter's identity to the reported person.
3. **In-transaction Observer handlers for moderation events:**
   - Adds `ReportResolved` and `ReportDismissed` domain events (`models/report/events.py`). `ReportRepository` returns affected `(report_id, reporter_id)` rows via `RETURNING`, and `ReportService` dispatches them in the same transaction as the moderation action.
   - `services/notification_handlers.py` registers observers for `ReportResolved`, `ReportDismissed`, `AnimalRemovedByAdmin` (`listing_removed` to the listing owner), and `ApplicationRemovedByAdmin` (`request_removed` to the reported participant(s), excluding any participant who filed the report via `exclude_recipient_ids` so reporters only receive `report_resolved`).
   - Each handler emits `NotificationAdded`, giving live Ably toasts and header unread counts automatically (ADR 0041).
   - Moderation kinds are not added to `NOTIFICATION_EMAILS`; suspension email delivery remains handled by `AccountSuspendedEmail` on `UserSuspended` (ADR 0046).
4. **Visible administrator removal reason on blocked listings and requests:**
   - `SentRequest`, `ReceivedRequest`, and `routers/adoption.py` expose `is_removed_by_admin` and `admin_removal_reason`.
   - The frontend renders `AdminRemovalNotice` on blocked listings (`/animals/mine`, `/animals/[id]`, `/animals/[id]/edit`) and blocked requests (`/requests` Sent/Received lists and `/requests/[id]`), and links `listing_removed` and `request_removed` notifications directly to those pages.

## Alternatives considered

- **Separate `moderation_notifications` table with `UNION ALL` reads:** Keeps `application_id NOT NULL`, but duplicates CRUD, unread counts, pagination, and migrations for the same domain concept.
- **Storing notification text in the database:** Simpler query, but breaks ADR 0035's rule that animal names stay current and wording stays in one place on the frontend.

## Consequences

- (+) Single inbox, single live-update channel, and DB-enforced FK + `CHECK` integrity.
- (+) Reporter identity cannot leak through moderation notifications or live events.
- (+) Creators of blocked listings and blocked requests immediately see their item and the administrator's reason.
- (-) `_VIEW` in `NotificationRepository` uses `LEFT JOIN`s and `NotificationResponse` / `NotificationItem` carry nullable target fields.
