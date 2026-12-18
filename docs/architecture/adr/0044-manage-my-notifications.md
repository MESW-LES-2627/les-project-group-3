# ADR 0044: Managing my notifications

| | |
| :-- | :-- |
| **Status** | Proposed |
| **Date** | 2026-12-12 |
| **Scope** | US-42 (#159) |
| **Related** | [0035-notifications](0035-notifications.md) (this amends its decision on "no delete and no mark all as read" and settles two of its pending points), [0041-live-notifications](0041-live-notifications.md) |

## Context

US-32 (ADR 0035) lets a person open one notification at a time: opening marks it
read and leads to where it is acted on. There is no way to clear the list without
opening each one, and ADR 0035 left "deleting notifications and mark all as read" and
"should opening the conversation mark its message notification read?" for the team.
US-42 asks for both: mark one or all read and delete from the list, and entering a
conversation reads its unread message notification.

## Decisions

1. **Three endpoints, all on the caller's own rows.**
   * `POST /me/notifications/read` marks all of the caller's notifications read, also
     those beyond the list's limit of 30, and answers `{unread_count}`.
   * `DELETE /me/notifications/{id}` deletes one for good: `204`, or `404` when there
     is none or it is someone else's, like opening one.
   * `POST /applications/{id}/notifications/read` marks the caller's unread
     `message_posted` notification of that conversation read and answers
     `{unread_count}`. A request the caller is not part of changes nothing and answers
     their own count, so it reveals nothing about the request.
   * Marking one read from the list reuses `POST /me/notifications/{id}/read`.
2. **Set-based updates.** Marking all or a conversation read is one `UPDATE` with
   `read_at IS NULL`, not a load of every `Notification` and a call to `mark_read`.
   The rule `mark_read` keeps, the first read time wins, is the same in the `WHERE`,
   as the existing single update already does.
3. **Hard delete.** A deleted notification is gone. If it was the unread message
   notification of a conversation, the next message creates a new one: a new
   notification, not the deleted one back.
4. **A conversation is read when it is entered, not while it is open.** Messages that
   arrive while the conversation is open still raise the count, as they did before (the
   toast is already not shown on that page, ADR 0041).
5. **The browser marks it, once, after the page opens.** A client component on
   `/requests/{id}` calls a Server Action once per request, and the count the backend
   answers goes to the header's bell as the local bus event `notifications.counted`.
   The bell drops any count it asked for before that event, so the refresh it does on
   every page change cannot bring back the old number. When a live notice arrived while
   that count was being asked for, which one the database saw first is unknown, so the
   bell asks for the count again. The header after a list action is keyed on the count
   and the list, so it always starts from the count the server just read.
6. **The list's actions stay on the list.** Mark one, mark all and delete are Server
   Actions that draw the header again (`revalidatePath`) and show `/notifications`;
   when the backend cannot be reached they show the same "could not do that" line.
   Delete asks for no confirmation.

## Alternatives considered

* **The request page marks it on the server while it renders.** The header with the
  count is rendered at the same time, so it could show the old number until the next
  page change, and the acceptance criterion would fail where people look.
* **`GET /applications/{id}/messages` marks it on the first load.** The same problem
  with the header, and a read that writes is a hidden effect that every client and test
  of the chat would carry.
* **Soft delete (`deleted_at`).** Nothing reads deleted notifications back, so it
  would only be a filter on every query.

## Pending team agreement

* Delete without a confirmation.
* Only entering a conversation reads it, not the messages that arrive while it is open.
* Hard delete rather than hiding.

## Consequences

* ADR 0035's "no delete and no mark all as read" no longer holds.
* The header's count is right right after entering a conversation, without drawing the
  page again; in another tab it catches up on the next page change, as before.
* One more request when a conversation page opens.
