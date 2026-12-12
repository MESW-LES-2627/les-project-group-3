# ADR 0042: Admin user report counts across moderation targets

| | |
| :-- | :-- |
| **Status** | Accepted |
| **Date** | 2026-12-11 |
| **Scope** | Admin moderation report counts (US-46; AT-41) |
| **Related** | [0036-reporting](0036-reporting.md), [0037-admin-report-review](0037-admin-report-review.md) |

## Context

Platform administrators reviewing a pending report need to see how many times the
reported user has been reported across the entire platform (listings, requests, and
conversations), broken down by status, so they have context about repeat offenders
before deciding whether to suspend them.

## Decision

1. **Dedicated moderation count endpoint (Option A):** Expose
   `GET /admin/users/{user_id}/report-counts` protected by `require_platform_admin`
   (returning `403` for non-administrators and `404` when the user does not exist).
   This keeps cross-target aggregation decoupled from individual report detail queries
   and makes the count endpoint directly reusable for user suspension workflows.
2. **Reported user on report detail responses:** Include `reported_user` (`id`,
   `display_name`, `username`, never `email`) in `ListingReportDetailResponse`,
   `RequestReportResponse`, and `MessageReportDetailResponse` so the admin report
   detail view knows which user's counts to fetch.
3. **Reported-user resolution across target categories:**
   - **Listing reports (`reported_animal_id`):** `animals.owner_id`.
   - **Request and conversation reports (`reported_request_id` or
     `reported_conversation_id`):** the counterparty in `adoption_applications`
     (`applicant_id` when `reporter_id = owner_id`, otherwise `owner_id`).
4. **Status breakdown and semantics (`UserReportCounts`):** Return `total`, `pending`
   (aggregating `pending` and `under_review`), `resolved`, and `dismissed` so `total`
   always equals `pending + resolved + dismissed`:
   - `resolved` means the reported user committed wrongdoing and the administrator
     took corrective moderation action (e.g., removing a listing, removing/closing
     a request, or suspending/removing the user). Reports cannot be manually marked
     `resolved` without such an action.
   - `dismissed` means the administrator found no wrongdoing and took no action.
