# ADR 0041: Notifications that arrive as they happen

| | |
| :-- | :-- |
| **Status** | Proposed |
| **Date** | 2026-12-07 |
| **Scope** | US-39 (#155); AT-40 |
| **Related** | [0029-chat](0029-chat.md) (this amends its decisions 4 and 5), [0035-notifications](0035-notifications.md) (this settles its pending "live badge"), [0017-adoption-base](0017-adoption-base.md) |

## Context

US-32 (ADR 0035) writes a notification in the transaction of the change that caused
it, but a person only sees it on the next page load: the header count is asked for
again when the page changes, and nothing tells an open tab. The chat (ADR 0029)
already has one Ably channel per person, `user:<id>`, a `LiveAnnouncer` that
publishes after the commit, a connection in the root layout and a toast for someone
else's message. US-39 asks for a toast you can open, leading to the right place, and
a header count that changes at once.

## Decisions

1. **One live notice per notification written: `notification.created`.** The US-32
   in-transaction handlers now return a domain event, `NotificationAdded(notification_id,
   recipient_id)` (`models/notification/events.py`), for each notification they write.
   Who is told what stays decided only there, so a new kind of notification (US-40,
   US-41, US-44) is live without more work.
2. **The id of the row that exists.** `NotificationRepository.add` returns the stored
   id (`RETURNING id`): a new message merged into an unread one (ADR 0035, decision 7)
   keeps that row's id, so the notice never names a notification that does not exist.
3. **Sent after the commit, to the recipient only.** `LiveAnnouncer.notification_added`
   reads the notification as the list shows it (`get_view`) and the unread count in a
   session of its own, and publishes to `user:<recipient>`: `id`, `kind`,
   `application_id`, `animal_name`, `other_name`, `other_username`, `created_at`
   (written as the API writes it) and `unread_count`. No message text. It is bounded
   by the same 3 s as the other notices, and a failure is logged and never undoes the
   notification. A notice's data may now hold numbers (`LiveData = dict[str, str |
   int]`).
4. **Toasts come only from notifications.** `toastFor` (`src/lib/live-events.ts`)
   turns `notification.created` into a toast whose text is the notifications list's
   (`notificationText`). `message.posted` no longer toasts; it only feeds the open
   chat. A message gets no toast on its own conversation's page, where the chat shows
   it; any other kind still does there, since that page does not refresh itself. The
   one who acted never gets a toast, because they never get a notification.
5. **Opening a toast is opening the notification.** Its "Open" button submits the
   US-32 Server Action `openNotificationAction`: it is marked read and the person goes
   where `notificationHref` says. The toast can also be closed, and closes itself after
   6 s.
6. **The header count follows the notices.** `NotificationsBell` listens on the tab's
   live bus: it takes `unread_count` from each `notification.created`, takes one off
   when a toast is opened (a local `notification.opened` event: the page it leads to
   can be the one already open, and then neither the server-drawn count nor the
   pathname changes), and asks again after the connection comes back. It still asks
   again on each page change.

## Alternatives considered

* **A live notice per adoption or chat event** (the `LiveAnnouncer` listening to
  submitted, accepted, declined): the rule of who is told would live in two places,
  and each new kind would need both changed, with texts that could drift from the
  list's.
* **Frontend only** (refresh the count on `message.posted` and `request.changed`):
  nothing is published for a new, accepted or declined request, so it cannot be live;
  polling was already turned down in ADR 0029.

## Consequences

* (+) One source of toasts, worded like the notifications list.
* (+) New kinds of notification are live as soon as their handler writes them.
* (−) A message now sends two notices after the commit (`message.posted` to both
  sides, `notification.created` to the other), one after the other; with Ably hanging
  the reply can wait up to twice the 3 s limit.
* (−) The message toast no longer says whether a photo or a document was sent.
* (−) Two notices published close together can arrive with their counts out of order;
  the next page change or notice corrects it.
* The automated part of AT-40 is `test_at_40_...`, through the endpoints with a
  recording publisher. The toast and the count are checked by hand in a browser with
  `ABLY_API_KEY` set.
