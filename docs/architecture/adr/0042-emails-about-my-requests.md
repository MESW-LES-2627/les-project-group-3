# ADR 0042: Emails about my requests

| | |
| :-- | :-- |
| **Status** | Proposed |
| **Date** | 2026-12-09 |
| **Scope** | US-33 (#125); AT-28 (#134) |
| **Related** | [0027-email-delivery](0027-email-delivery.md), [0035-notifications](0035-notifications.md), [0041-live-notifications](0041-live-notifications.md) |

## Context

US-32 (ADR 0035) writes a notification for each change to a request, and US-39
(ADR 0041) announces each one live with `NotificationAdded`. A person who is not on
the site sees none of it. ADR 0027 gave the backend one `EmailSender` (Mailpit
locally, Brevo on staging), so far used only for the auth emails the frontend asks
for. US-33 asks for an email when something happens to a request.

## Decisions

1. **An email follows a notification.** `NotificationEmailer.notification_added`
   (`services/notification_emails.py`) is an after-commit handler of
   `NotificationAdded`, like the live notice. Who is told stays decided only in the
   US-32 handlers, so the one who acted is never emailed.
2. **Only the kinds that opt in.** `NOTIFICATION_EMAILS` maps a kind to its email
   class; a kind missing from it sends none. US-33 opts in the four kinds there
   are: request received, accepted, declined and new message. A new kind (US-40,
   US-41, US-44) sends no email until its own story adds it.
3. **One email per unread conversation.** A new message merged into an unread
   message notification (ADR 0035, decision 7) sends nothing:
   `NotificationRepository.add` returns `StoredNotification(id, is_new)`, from
   `RETURNING id, (xmax = 0)`, and `NotificationAdded` carries `is_new`. After the
   person reads it, the next message is new and is emailed again. The live notice
   (ADR 0041) still goes out for every message.
4. **One layout, filled in per kind.** `NotificationEmail.message()` builds the email
   once (Template Method): a sentence, one link, and a line saying why they get it,
   as plain text and HTML with every name escaped. Each subclass gives its subject,
   sentence, button, path and reason. An email names only the other side's display
   name and the animal: never an address, a username or the text of a message. The
   link goes where opening the notification goes (`notificationHref`), on the new
   `SITE_URL` setting.
5. **Sent without holding the request.** The emailer hands the email to an
   `EmailQueue` (`services/email_queue.py`). `BackgroundEmailQueue` sends each one in
   an asyncio task and returns at once; at shutdown it waits up to 10 s for those
   still being sent. A failure is logged and never raised. Tests use
   `ImmediateEmailQueue`, which sends before `put` returns.

## Alternatives considered

* **An email for every message:** a lively chat would flood the inbox.
* **Wait a few minutes and email only if still unread:** the best for the reader,
  but it needs a scheduler the platform does not have.
* **Every kind emails unless switched off:** a new kind would start sending emails
  without anyone deciding it should.
* **Templates as Jinja2 files:** eight files for four emails of one sentence each,
  and a new direct dependency. The layout lives in one method, so moving it to a
  template later changes only that method.
* **Await the send in the handler, with a short timeout:** a slow mail server would
  slow every request, accept and message, and a short limit would drop emails.
* **An outbox table and a worker that retries:** no email lost, but a migration and
  a second process on Render for a nudge whose record, the notification, is already
  kept.

## Consequences

* (+) An email for each kind of notification is one class and one line in the map.
* (+) The click never waits for the mail server.
* (−) Best effort: an email still being sent when the process dies, or that the mail
  server refuses, is lost. The notification is still there.
* (−) The link in an email does not mark the notification read; opening the
  conversation does not either (US-42).
* (−) Emails go to the address given at sign-up, confirmed or not, until US-45.
* Staging needs `SITE_URL` set on Render. The automated part of AT-28 is
  `test_at_28_...`, through the endpoints with an in-memory sender; the emails are
  checked by hand in Mailpit (`localhost:8025`).
