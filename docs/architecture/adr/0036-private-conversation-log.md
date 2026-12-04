# ADR 0036: A private log on each conversation

| | |
| :-- | :-- |
| **Status** | Proposed |
| **Date** | 2026-12-02 |
| **Scope** | US-38 (#143); AT-37 |
| **Related** | [0017-adoption-base](0017-adoption-base.md), [0020-seeing-and-withdrawing-my-requests](0020-seeing-and-withdrawing-my-requests.md), [0029-chat](0029-chat.md), [AdoptionPipeline](../../domain/AdoptionPipeline.md) |

## Context

Once a request is accepted, owner and applicant talk in the conversation (ADR 0029)
for days before the handover. Each of them wants to keep their own notes: what was
said, what they saw on a visit, and reminders such as "vet on Saturday at 10h". These
notes are personal: the other side must never read them. They belong to one request,
and they should stop changing once the request has ended, like the conversation.

## Decisions

1. **`LogEntry` is its own aggregate** (`models/conversation/log_entry.py`, table
   `patas.log_entries`, migration `0018`): `id`, `application_id` (FK requests),
   `author_id` (FK users), `entry_date` (a date), `body`, `created_at`, `updated_at`.
   Like `Message`, the request never loads its entries. "One log per person per
   request" needs no table of its own: it is the entries with the same
   `(application_id, author_id)`.
2. **The text rules live in the entry**: trimmed, 1 to 2000 characters
   (`MAX_LOG_ENTRY_LENGTH`, `InvalidLogEntry` -> 422), with the same `CHECK` in the
   database. Unlike a message, an entry can be revised (`LogEntry.revised` keeps its
   id, author and creation time) and erased.
3. **The request decides when, the author decides whose.**
   `AdoptionApplication.write_log` checks the caller is a participant;
   `revise_log` and `erase_log` check the entry is the caller's and of this request
   (`ApplicationUnauthorized`). Then the State pattern decides: only `AcceptedState`
   allows a change; every other state refuses with `InvalidTransition` -> 409
   `conversation_closed`, the same answer as the chat's composer. So the log reads
   but no longer changes once the request is adopted, declined or withdrawn.
4. **Private means invisible.** Reading, changing or deleting is 404 for someone
   who is neither side, for a request never accepted (no conversation, no log), and
   for an entry that is not the caller's (ADR 0020, decision 5). The API never
   returns an author: `GET /applications/{id}/log` returns only the caller's entries.
5. **API** (`routers/conversation_log.py`, `services/conversation_log.py`):
   `GET`, `POST` (201) `/applications/{id}/log`; `PUT` (200) and `DELETE` (204)
   `/applications/{id}/log/{entry_id}`. `PUT`, not `PATCH`: the form always sends
   both the date and the text. Writes take the usual locks
   (`lock_animal_and_application`, ADR 0017 decision 8), so an entry cannot land after
   a concurrent decline (`tests/integration/conversation/test_log_races.py`).
6. **Any date, and reminders are only visual.** The backend accepts past, today and
   future dates and never compares with "today". The page (`src/lib/conversation-log.ts`)
   shows entries after the browser's own today under "Upcoming", nearest first, then
   the rest, latest day first; an entry leaves "Upcoming" by itself when its day
   comes. The browser's day, not the server's, because the server (UTC) does not know
   the person's time zone; while the page is first drawn on the server nothing is
   upcoming yet. No reminder is sent: that would need a scheduled job, which Patas
   does not have.
7. **Nothing is announced.** No domain event, notification or Ably message: the log
   concerns one person, who sees the change on the page they changed it from (the
   Server Action revalidates `/requests/{id}`).
8. **On the page**, the log is a "My log" section below the chat and the handover
   checklist, not a tab beside them, so the conversation keeps its width.

## Alternatives considered

* **A `ConversationLog` aggregate per (request, author) owning its entries.** Makes
  "one log per person" explicit, but adds a table and a class with no behaviour of
  its own: every rule is about one entry or about the request's state.
* **The entries as JSON on the request.** The request would carry both sides' private
  notes on every load, and the database could not check the text.
* **Only past or today's dates.** Simpler, but the user wanted to keep reminders in
  the same place.

## Pending team agreement

* Future dates allowed, as visual reminders only.
* Read-only once the request ended, including after an adoption.
* The 2000-character limit, and that deleting an entry really deletes it.

## Consequences

* (+) The rules sit in the domain and are tested without HTTP
  (`tests/unit/models/conversation/test_log_entry.py`, `test_application.py`); AT-37
  (`tests/acceptance/test_at_37_each_side_keeps_its_own_private_log.py`) goes through
  the endpoints to the database.
* (+) A future "alert me on the day" can read `log_entries` by `entry_date` without
  changing this model.
* (−) The page does one more backend call when it opens a conversation.
* (−) "Upcoming" depends on the browser's clock; a wrong clock moves entries between
  the two groups (only the display, never the data).
