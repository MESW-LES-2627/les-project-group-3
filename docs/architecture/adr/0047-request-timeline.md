# ADR 0047: Append-only timeline of an adoption request

| | |
| :-- | :-- |
| **Status** | Proposed |
| **Date** | 2026-12-16 |
| **Scope** | US-26 (#118); AT-43 (#191) |
| **Related** | [0017-adoption-base](0017-adoption-base.md), [0020-seeing-and-withdrawing-my-requests](0020-seeing-and-withdrawing-my-requests.md), [0035-notifications](0035-notifications.md), [0045-notifications-when-a-request-ends](0045-notifications-when-a-request-ends.md), [0046-admin-user-suspension](0046-admin-user-suspension.md), [AdoptionPipeline](../../domain/AdoptionPipeline.md) |

## Context

Owners and applicants need to see everything that happened to an adoption request and when, including requests that were never accepted (and therefore never had a conversation). Previously, `AdoptionApplication` stored only its latest status and a single `owner_note` column, so accepting a request with one note and later declining it with another overwrote the acceptance reply, and no chronological audit trail existed for transitions or close reasons.

## Decisions

1. **Append-only timeline table populated by in-transaction event handlers (Observer pattern).**
   - `patas.application_timeline_entries` stores immutable `TimelineEntry` records (`id`, `application_id`, `kind`, `actor_role`, `note`, `created_at`) indexed by `(application_id, created_at, id)`.
   - Handlers in `services/timeline_handlers.py` register on `EventDispatcher` in `main.py` alongside `adoption_handlers` and `notification_handlers`. Each entry commits or rolls back atomically with the transition that caused it, without coupling `AdoptionApplication` to timeline persistence.

2. **Carry associated text on domain events.**
   - `AdoptionService` dispatches events before saving `update(application)`, so reading `owner_note` from the database inside a handler would observe stale text.
   - `ApplicationSubmitted`, `ApplicationAccepted`, and `ApplicationDeclined` carry an optional `note`; `ApplicationClosed` and `ApplicationRemovedByAdmin` carry an optional `reason`.
   - `adoption_handlers.py` passes the close reason when closing open requests on adoption (`"Animal was adopted by someone else"`), owner unpublish (`"Listing was unpublished by the owner"`), or admin listing removal (`"Listing was removed by an administrator"`). `ReportService.suspend_user` (ADR 0046) passes `"A participant's account was suspended"` when it closes the open and accepted requests of a suspended user. `ApplicationClosed` also keeps `was_accepted` from ADR 0046, so an accepted request closed by a suspension still releases its animal.

3. **Dedicated lazy-loaded endpoint: `GET /applications/{application_id}/timeline`.**
   - Returns chronological `list[TimelineEntryResponse]` (`id`, `kind`, `actor_role`, `note`, `created_at`).
   - Authorization mirrors `GET /applications/{id}` (ADR 0020): only the owner or applicant receives `200`; any other authenticated user receives `404`; unauthenticated visitors receive `401`.
   - Keeping the timeline on its own endpoint avoids inflating `/me/applications` and `/me/received-applications` for cards the user never expands.

4. **Migration `0026` backfill and demo seeder.**
   - Migration `0026_application_timeline.py` (after `0025_user_suspension.py`) creates the enum, table, and index, and backfills timeline rows from existing `patas.adoption_applications` rows.
   - `demo_applications.py` populates realistic chronological timeline entries for all seeded demo requests.

5. **Collapsible timeline inside every request card on `/requests`.**
   - Both Sent and Received request cards render a collapsed-by-default `RequestTimeline` disclosure that loads entries via `loadTimelineAction` on first expand and refreshes automatically if the request's status or confirmation timestamps change.

## Alternatives considered

- **Embedding timeline entries in `SentRequestResponse` and `ReceivedRequestResponse`:** avoids a round-trip on expand, but always queries and transfers timeline history for every card on `/requests` even when collapsed.
- **Deriving the timeline from columns on `adoption_applications`:** cannot preserve separate accept and decline notes or close reasons.

## Consequences

- (+) `AdoptionApplication` remains decoupled from timeline persistence; failed transitions roll back their timeline entries automatically.
- (+) Every transition preserves its own timestamp and associated note or reason, including on requests that never started a conversation.
- (-) Expanding a card performs one lightweight request to fetch its timeline entries.
