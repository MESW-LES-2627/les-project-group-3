# ADR 0036: Persisting reports against listings, requests, and conversations

| | |
| :-- | :-- |
| **Status** | Accepted |
| **Date** | 2026-12-02 |
| **Scope** | Reporting moderation records (US-34; AT-30) |
| **Related** | [0029-chat](0029-chat.md), [0017-adoption-base](0017-adoption-base.md) |

## Context

Registered users need to report animal listings, adoption requests, or the
conversations attached to those requests. Reports must remain associated with real
records, and a reporter must not be able to submit another active report for the same
target.

## Decision

1. A `reports` row identifies its reporter and stores one target using three nullable
   foreign keys: `reported_animal_id`, `reported_request_id`, and
   `reported_conversation_id`. A database check requires exactly one target. Requests
   and conversations each reference `adoption_applications.id`: requests are stored
   there, and a conversation is the set of messages grouped by that application. The
   separate columns preserve whether a report concerns the request or the whole chat;
   individual messages are not report targets.
2. Reports store a nonblank reason, timestamps, and a `report_status` (`pending`,
   `under_review`, or `resolved`). A partial unique index for each target type prevents
   the same reporter from creating a second report while the first is pending or under
   review. A resolved report no longer blocks a new one.
3. Deleting a reporter cascades their reports. Deleting a reported target is restricted
   while a report refers to it, preserving moderation references.
4. Reporting user profiles is out of scope for now. Reporters currently have no
   information about a user beyond their interactions with them, so they can report
   the request or conversation instead. User-profile reporting may be reconsidered if
   that changes.
5. Authenticated users submit a report through `POST /reports` with a nonblank
   `reason` and exactly one of `reported_animal_id`, `reported_request_id`, or
   `reported_conversation_id`. A request or conversation can be reported only by
   its owner or applicant; a conversation must belong to a request that was accepted
   at least once. A missing or inaccessible target is returned as not found, and a
   duplicate active report is returned as a conflict.
6. On an animal detail page, the report control is shown only to authenticated users
   other than the animal's publisher.
7. Authenticated users can query `GET /me/reports/active` to retrieve only the target
   types and IDs for their pending or under-review reports. On initial page load, each
   matching report control is disabled and displays the same “Report submitted” label
   shown after a successful submission. Resolved reports are omitted, so they do not
   disable the control and a new report can be submitted as described in decision 2.

## Consequences

* (+) PostgreSQL enforces target existence, exactly-one-target, and active duplicate
  rules, including concurrent submissions.
* (+) Moderation can query reports by status and creation time.
* (−) Adding a new reportable type requires another target column, foreign key,
  exactly-one check update, and active-report index. Request and conversation reports
  have separate report categories but point to the same adoption application record.
* (−) The schema records moderation status, but not a detailed action history or
  resolution explanation.
