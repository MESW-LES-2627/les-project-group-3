# ADR 0038: Administrator removal of reported listings

| | |
| :-- | :-- |
| **Status** | Accepted |
| **Date** | 2026-12-03 |
| **Scope** | Admin listing moderation following AT-30 |
| **Related** | [0012-owner-animals-and-unpublishing](0012-owner-animals-and-unpublishing.md), [0036-reporting](0036-reporting.md), [0037-admin-report-review](0037-admin-report-review.md) |

## Context

The read-only report review in ADR 0037 is insufficient when a listing needs to be
removed. Admin removal must remain distinct from an owner's reversible unpublishing,
and owners need to understand why their listing is no longer public.

## Decisions

1. Store administrator removal separately from `adoption_status`, with a boolean
   removal flag and a required, nonblank administrator justification. This preserves
   the owner's existing unpublish/republish state and records the reason shown to the
   owner.
2. Only a database-authorized platform admin can remove a listing, through a
   dedicated admin report action. The action and its side effects are atomic.
3. Removing a listing resolves all pending or under-review listing reports for that
   animal and closes its open adoption requests. Existing accepted adoption flows are
   not changed.
4. An admin-removed listing is excluded from public catalog, Matchmaker, saved-animal,
   compatibility, detail, and new-request access. Its owner can still open and edit
   it, sees a red removal tag and the admin's justification, and cannot republish it.
5. No restoration action is provided in this feature. Removal remains in force unless
   a future moderation workflow explicitly supports restoration.

## Consequences

* (+) Owner unpublishing and administrator removal retain distinct meaning and control.
* (+) The decision, reason, report closure, and closure of open requests commit
  together.
* (-) Restoring an administratively removed listing requires a future admin workflow.
