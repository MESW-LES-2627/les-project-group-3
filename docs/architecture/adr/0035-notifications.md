# ADR 0035: In-app notifications about my requests

| | |
| :-- | :-- |
| **Status** | Proposed |
| **Date** | 2026-11-30 |
| **Scope** | US-32 (#124); AT-36 (#142) |
| **Related** | [0017-adoption-base](0017-adoption-base.md) (this amends its decision 7), [0019-requesting-to-adopt](0019-requesting-to-adopt.md) (this amends its decision 10), [0020-seeing-and-withdrawing-my-requests](0020-seeing-and-withdrawing-my-requests.md), [0029-chat](0029-chat.md), [AdoptionPipeline](../../domain/AdoptionPipeline.md) |

## Context

Owners and adopters want to see, as soon as they open Patas, what happened to their
requests while they were away. The chat (ADR 0029) tells an open page live through
Ably, but nothing is kept for someone who was not looking. The adoption and
conversation use cases already record domain events and hand them to an
`EventDispatcher` (ADR 0017, decision 7) with two kinds of handler: in the
transaction, and after the commit.

No event existed for a new request: `AdoptionService.request_to_adopt` never
dispatched.

## Decisions

1. **What notifies whom.** A new request notifies the owner (`request_received`); an
   accepted or declined request notifies the applicant (`request_accepted`,
   `request_declined`, whether it was declined while open or after being accepted); a
   new message notifies the other side of the conversation (`message_posted`). The
   one who acted is never notified of their own action (except for an adoption, which
   both sides are told about; amended by
   [0045-notifications-when-a-request-ends](0045-notifications-when-a-request-ends.md)):
   `AdoptionApplication.other_side(user_id)` is the domain rule, and a stranger gets
   `ApplicationUnauthorized`. A new event, `ApplicationSubmitted`
   (`models/adoption/events.py`), is recorded by `AdoptionApplication.request()`, and
   `request_to_adopt` now dispatches and publishes like every other use case.
2. **A `Notification` entity in `patas.notifications`** (`models/notification/`,
   migration `0017`): `id`, `recipient_id` (FK users, `ON DELETE CASCADE`), `kind`
   (enum `patas.notification_kind`, `NotificationKind` in the domain),
   `application_id` (FK requests, `ON DELETE CASCADE`: it is only a pointer to its
   request), `created_at` and `read_at`. It keeps **no names**: the animal's name and
   the other side's name and username are joined when it is read (`NotificationView`,
   built by `NotificationRepository`), so they stay current. Indexes:
   `(recipient_id, created_at, id)` for the list, and `(recipient_id) WHERE read_at IS
   NULL` for the unread count. `Notification.mark_read` keeps the first time it was
   opened.
3. **Written in the same transaction, by in-transaction observers of the domain
   events** (`services/notification_handlers.py`, registered in `create_app` right
   after the adoption handlers, which only saves work: a refused change rolls back its
   notification with it). A committed
   change always has its notification, and a rolled back one never does. Observer,
   because four events in two services create notifications and the services must not
   know who listens; it reuses the `EventDispatcher` instead of calls in each use
   case. This **amends ADR 0017, decision 7**, which listed notifications among the
   after-commit announcements. The live Ably announcements (ADR 0029) stay after the
   commit, unchanged.
4. **API** (`routers/notifications.py`, `services/notifications.py`).
   `GET /me/notifications` returns `{unread_count, notifications}`: 30 of the caller's,
   shown newest first (`created_at, id` descending), and the count of all their unread
   ones. Unread ones are picked first when there are more than 30, so an old unread
   one can still be opened and the count can reach zero.
   Each item has `id`, `kind`, `application_id`, `animal_name`, `other_name`,
   `other_username`, `created_at` and `read_at`, where "other" is the other side of the
   request from the caller. `POST /me/notifications/{id}/read` marks one read and
   returns it, so the page picks where to go from server data; a second call returns
   it unchanged. There is no delete and no "mark all as read" (amended by
   [0044-manage-my-notifications](0044-manage-my-notifications.md)).
5. **Privacy.** Every query in `NotificationRepository` names the recipient, the
   update that marks one read included. Someone else's notification is a 404, the
   same as one that does not exist (ADR 0020, decision 5).
6. **Frontend.** `NotificationsLink` (`src/components/notifications/`) puts a
   "Notifications" link in the signed-in part of `SiteHeader`, with the unread count
   when it is above zero, rendered on the server with the rest of the header; if the
   backend is down it shows the link without a count. Below 640 px only the bell
   icon shows. The header row now wraps onto a second line when its items do not fit:
   staging's row had no spare width, so the link made it wider than a phone or a
   tablet and the page scrolled sideways. It sits in its own `Suspense`,
   so only the count waits for the backend: the rest of the header shows at once,
   with the link and no count until it arrives. The App Router keeps the root layout
   on a client-side navigation, so the link (`NotificationsBell`, a client component)
   asks `GET /api/notifications/unread-count` again whenever the pathname changes
   (`fetchUnreadCount` in `src/lib/unread-count.ts`) and keeps its count when that
   fails. `/notifications` (`src/app/notifications/page.tsx`) lists them newest
   first, unread ones highlighted. Opening one is the Server Action `openNotificationAction`, which marks
   it read, revalidates the layout so the count is redrawn, and goes to the request
   (`notificationHref` in `src/lib/notifications.ts`): a received request to the
   Received tab of `/requests` (where the owner answers), an accepted request or a new
   message to `/requests/{id}` (the conversation), a declined request to `/requests`
   (the Sent list shows the owner's note). The text of each notification is built by
   the frontend from the kind and the names (`notificationText`), and an item of an
   unknown kind is dropped, so a kind added later does not break the page.
7. **One unread new-message notification per conversation.** A unique partial index
   on `(recipient_id, application_id) WHERE kind = 'message_posted' AND read_at IS
   NULL`, with `INSERT ... ON CONFLICT DO UPDATE SET created_at` in
   `NotificationRepository.add`, keeps one and moves it to the top, so a chat does not
   flood the list. Once it is opened, the next message creates a new one. Dropping the
   index and the `ON CONFLICT` clause gives one per message. A merged one keeps the
   existing row's id, not the new `Notification`'s.

## Alternatives considered

* **An after-commit handler:** what ADR 0017 planned. A crash between the commit and
  the publish would leave a committed request without its notification, and the
  notification would need its own transaction.
* **A call in each use case:** four use cases would know about notifications, and the
  next event would need another edit in adoption code.
* **Copying the names into the row:** simpler reads, but a renamed person would show
  under their old name.
* **The backend building the sentence:** the frontend already builds what the user
  reads from data (the chat's `MessageNotice`), and wording stays in one place.
* **A live badge through Ably:** see Pending team agreement.

## Pending team agreement

`AGENTS.md` section 6 asks for business rules to be agreed with the team before they
are implemented. The code already follows these proposals:

* ~~Which other events notify, and whom: a withdrawn request (to the owner), the other
  side confirmed the handover, adopted, closed (the animal was adopted by someone else
  or unpublished)~~: settled by
  [0045-notifications-when-a-request-ends](0045-notifications-when-a-request-ends.md).
  Reminders for requests waiting for an answer are still open.
  ~~[AdoptionPipeline](../../domain/AdoptionPipeline.md) sections 3 and 5 still plan a
  notification for every transition.~~ Section 5 now lists who is told.
* Email notifications for the same events (`docs/product/MVP.md` lists them; the
  email sender of [0027-email-delivery](0027-email-delivery.md) exists).
* ~~Deleting notifications and "mark all as read"~~: settled by
  [0044-manage-my-notifications](0044-manage-my-notifications.md).
* ~~A live badge~~: settled by [0041-live-notifications](0041-live-notifications.md)
  (a `notification.created` notice per notification written).
* Diogo's alternative: a red dot on the Requests link instead of a separate
  Notifications link with a count.
* One unread new-message notification per conversation (decision 7) against one per
  message.
* A message already read live in the open chat leaves its notification unread until
  it is opened. Should opening the conversation mark it read? Settled by
  [0044-manage-my-notifications](0044-manage-my-notifications.md): entering it does.
* Where each kind leads (decision 6).
* The wording of the four texts, the limit of 30 shown, and picking unread ones first
  when there are more (decision 4).
* A deleted request takes its notifications with it (`ON DELETE CASCADE`); today a
  request is only deleted with the applicant's account (migration `0007`).
* How long notifications are kept (no clean-up for now).

## Consequences

* (+) A notification is committed if and only if the change that caused it is;
  `tests/integration/notifications/test_notifications_in_the_same_transaction.py`
  proves the row exists inside the transaction and rolls back with it.
* (+) The adoption and conversation code is untouched apart from the new event; a new
  kind of notification is a new handler and a new enum value.
* (−) One extra `SELECT` of the request per notifying event, inside the transaction.
* (−) One backend call per page for a signed-in person: on a full load the server
  draws the count, and on a client-side navigation the browser asks the Next.js
  route, which asks the backend for the whole list to read its count.
* (−) The four kinds are listed in the backend enum, the database enum (a new kind
  needs a migration) and `src/lib/notifications.ts`. A test checks the database enum
  against `NotificationKind`; the frontend list is kept in step by hand.
* The automated part of AT-36 is `test_at_36_...`: it goes through the endpoints to
  the database, including a refused request and a refused accept that notify nobody.
  The header, the page and the redirect are checked by hand in a browser.
