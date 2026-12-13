# ADR 0042: Administrator dismissal and removal of reported requests and conversations

| | |
| :-- | :-- |
| **Status** | Accepted |
| **Date** | 2026-12-11 |
| **Scope** | Admin request and conversation moderation (US-47, AT-41) |
| **Related** | [0036-reporting](0036-reporting.md), [0037-admin-report-review](0037-admin-report-review.md), [0038-admin-listing-removal](0038-admin-listing-removal.md) |

## Context

[ADR 0038](0038-admin-listing-removal.md) introduced administrator dismissal and removal for reported animal listings, leaving request and conversation (message) reports read-only. Administrators need the same ability to dismiss unfounded request/conversation reports or remove a problematic adoption request (and its associated conversation) with a required justification.

## Decisions

1. **Distinct `dismissed` vs `resolved` outcomes:**
   - Dismissing a pending request or message report (`POST /admin/reports/requests/{report_id}/dismiss` or `POST /admin/reports/messages/{report_id}/dismiss`) sets `status = 'dismissed'` atomically (`WHERE id = :report_id AND status = 'pending'`), leaves the request unchanged, removes the report from the pending queue, and allows the reporter to report the target again.
   - `resolved` is never set manually via an endpoint; it is set automatically only when an administrator takes a moderation action.
2. **Admin removal of adoption requests (`migration 0023`):**
   - `patas.adoption_applications` gains `is_removed_by_admin` (`BOOLEAN NOT NULL DEFAULT false`) and `admin_removal_reason` (`TEXT NULL`), enforced by a check constraint requiring a non-blank reason iff `is_removed_by_admin` is true.
   - `adoption_applications_accepted_at_status_check` is updated to allow `status = 'closed'` when `is_removed_by_admin` is true and `accepted_at IS NOT NULL`, so an accepted request removed by an admin can transition to `closed` while preserving `accepted_at` for conversation auditability.
3. **Domain behavior (`AdoptionApplication.remove_by_admin`):**
   - Removing an `open` or `accepted` request transitions it to `closed`; removing an already-ended non-adopted request (`declined`, `withdrawn`, `closed`) marks it removed without altering its terminal status.
   - Removing an `adopted` request or repeating removal is refused (`InvalidTransition`), and a blank reason is refused (`InvalidApplication`).
   - When an `accepted` request is removed, `ApplicationRemovedByAdmin(was_accepted=True)` triggers `release_animal` so the reserved animal becomes `available` again.
4. **Atomic resolution across request and conversation reports:**
   - Removing a request from either `POST /admin/reports/requests/{report_id}/remove` or `POST /admin/reports/messages/{report_id}/remove` resolves all active (`pending` or `under_review`) request and conversation reports targeting that `application_id` in the same transaction.
   - Already-removed requests and their conversations cannot be reported again (`WHERE id = :id AND NOT is_removed_by_admin FOR KEY SHARE`), preventing new pending reports from racing with or arriving after removal.

## Consequences

* (+) `dismissed` and `resolved` retain clear, consistent semantics across listings, requests, and conversations.
* (+) Removing an accepted request atomically frees the reserved animal and resolves both request and conversation reports for that application.
* (+) Concurrent or repeated dismiss/remove calls on an already-handled report return `404` cleanly.
