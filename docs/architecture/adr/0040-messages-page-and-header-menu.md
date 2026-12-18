# ADR 0040: The Messages page, one request per page, and the My Patas menu

| | |
| :-- | :-- |
| **Status** | Proposed |
| **Date** | 2026-12-05 |
| **Scope** | US-43 (#172), Task #175; AT-39 |
| **Related** | [0020-seeing-and-withdrawing-my-requests](0020-seeing-and-withdrawing-my-requests.md), [0029-chat](0029-chat.md), [0030-chat-files](0030-chat-files.md), [0036-private-conversation-log](0036-private-conversation-log.md) |

## Context

A conversation starts when an owner accepts a request (ADR 0029) and stays readable
after the request ends. Until now the only way back to one was `/requests`, the right
tab (Sent or Received) and the right card. The conversation page itself found its
request by fetching both full lists of requests and searching them.

The header had grown to six links plus the greeting, the bell and Log out, and on a
phone the links were simply hidden: there was no way to reach My animals, Requests or
Profile from a phone.

## Decisions

1. **`ConversationSummary` is a read model** (`models/conversation/conversation_summary.py`),
   like `SentRequest` and `ReceivedRequest` (ADR 0020): it answers what one row of the
   Messages page shows and holds no rules. No conversations table: a conversation is
   a request with `accepted_at` set, and a table would repeat its status.
2. **One query for both roles** (`ConversationSummaryRepository.list_for`): the caller
   is the owner or the applicant; the other person is picked with a `CASE`; the newest
   message comes from a `LEFT JOIN LATERAL` (newest `sent_at`, then `id`, as in the
   chat). Only requests with `accepted_at` appear, so open and closed requests never
   do. The order is decided here: most recent activity first, where activity is the
   last message or, without one, the acceptance.
3. **`GET /me/conversations`**, under `/me/` like `/me/applications`: only the caller's
   conversations, never anyone else's. For a photo or PDF the last message carries its
   kind and no text: never the file's name or key (ADR 0030).
4. **Active and Ended are grouped on the page.** Active is `accepted`, the same rule
   that lets a message be sent (`canSend`); every other status a conversation can have
   (`declined`, `withdrawn`, `adopted`) is Ended and shows its status. The page keeps
   the backend's order inside each group.
5. **`GET /applications/{id}`** returns `{role, request}`: the request as the received
   list shows it when the caller owns the animal (`role: owner`, compatibility notes
   included), or as the sent list shows it when the caller asked (`role: applicant`);
   404 to anyone else (ADR 0020, decision 5). The list and this read share their SQL
   and row mapping, and the compatibility notes are worked out by one helper. The
   conversation page now makes this one call; `findConversation` is gone.
6. **The My Patas menu** (Task #175). The header keeps what anyone can use (Browse
   animals, Matchmaker), the bell and one "My Patas" button. Its panel holds My
   animals, Requests, Messages, Profile, Reports for platform admins (still drawn on
   the server) and Log out. On a phone the same panel also carries Browse and
   Matchmaker; signed-out visitors get a small menu with those two.
7. **One list of links, one rule for the current page** (`src/lib/navigation.ts`): the
   page belongs to the link with the longest matching path, so `/animals/mine` is My
   animals, not Browse, and a conversation (`/requests/<id>`) counts as Messages. That
   link is highlighted and marked `aria-current="page"`.
8. **The menus slide out in CSS**, with no animation library: the panel stays mounted
   (`inert` while closed) so it can animate both ways; it opens with the project's
   `--ease-out-expo` and closes faster; with reduced motion it only fades. It closes on
   Escape (focus back to the button), on a press outside and on a page change
   (`useDismissable`).

## Consequences

- One request page load is one small call instead of two full lists.
- Reaching a conversation is one click from any page, also on a phone.
- My pages cost one click more on a large screen; in exchange the header is short.
- Unread counts on the Messages link are not part of this: they belong to US-39.
