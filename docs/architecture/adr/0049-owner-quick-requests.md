# 0049. Owner One-Tap Quick Requests (US-23)

- **Status:** Accepted
- **Date:** 2026-12-17
- **Issue:** #115 (US-23: Ask the adopter for something with one tap)
- **Acceptance tests:** AT-44 (`patas-backend/tests/acceptance/test_at_44_owner_quick_requests.py`)
- **Related ADRs:** [0029-chat.md](0029-chat.md), [0030-chat-files.md](0030-chat-files.md), [0035-notifications.md](0035-notifications.md), [0040-messages-page-and-header-menu.md](0040-messages-page-and-header-menu.md), [0041-live-notifications.md](0041-live-notifications.md)

## Context

In an accepted adoption conversation, an animal's owner often asks the adopter for the same follow-up details (photos of the home, photos of other pets, or arranging a meeting). US-23 lets the owner send any of those three prompts with one tap, while enforcing two business rules on the server:

1. Only the **owner** can send quick requests (the adopter cannot).
2. Quick requests are allowed only while the adoption request is in **`accepted`** status.

Once sent, the prompt must behave like any other conversation message: persisted in PostgreSQL, visible to both sides (including after reload), shown in `/conversations` previews, creating an in-app notification, and publishing a live notice without leaking message text.

## Decision

Implement **Option B**: add a dedicated endpoint (`POST /applications/{application_id}/quick-requests`) backed by a domain `StrEnum` (`QuickRequestKind`) that persists prompts as regular text messages (`kind = 'text'`) by reusing `AcceptedState.post_message` and `Message.write`. **No database migration is added.**

### Backend

- **`models/conversation/quick_request.py`**: Defines `QuickRequestKind(StrEnum)` with the three allowed keys and owns their canonical English message text:
  - `home_photos` → `"Could you share some photos of your home?"`
  - `other_pets_photos` → `"Could you share some photos of your other pets?"`
  - `meeting` → `"Would you like to arrange a meeting?"`
- **`models/adoption/application.py`**: Adds `AdoptionApplication.send_quick_request(by_user_id, kind, at)`, which checks `self._require(by_user_id, self.owner_id, ...)` (raising `ApplicationUnauthorized`) before delegating to `self._state.post_message(self, by_user_id, kind.message_body, at)` (raising `InvalidTransition` for any state other than `accepted`).
- **`services/conversation.py`**: Adds `ConversationService.send_quick_request`, acquiring locks in the existing order via `lock_animal_and_application`, returning `None` for unknown requests or non-participants, storing the message via `MessageRepository`, and dispatching/publishing `MessagePosted` through the existing dispatcher so in-app notifications and Ably `message.posted` notices fire unchanged.
- **`routers/conversation.py`**: Exposes `POST /applications/{application_id}/quick-requests` with `QuickRequestBody` (`ConfigDict(extra="forbid")`), returning `MessageResponse`:
  - `201 Created`: owner sends a valid `kind` in an `accepted` conversation.
  - `403 Forbidden`: adopter calls the endpoint (`ApplicationUnauthorized`).
  - `404 Not Found`: request does not exist or caller is neither side.
  - `409 Conflict`: `{"code": "conversation_closed", "message": ...}` when the request is not `accepted`.
  - `422 Unprocessable Entity`: unknown `kind` or unexpected JSON field.

### Frontend

- **`src/lib/conversation.ts`**: Adds `QUICK_REQUEST_KINDS`, `QUICK_REQUEST_OPTIONS` (UI labels: `"Photos of your home"`, `"Photos of your other pets"`, `"Schedule a meeting"`), `isQuickRequestKind`, `SendQuickRequestAction`, and the `"forbidden"` error outcome.
- **`src/lib/conversation-api.ts`**: Adds `postQuickRequest(applicationId, kind)`, validating the UUID before fetching and mapping HTTP `201`, `403`, `404`, `409`, and unexpected failures to `SendOutcome`.
- **`src/app/requests/actions.ts`**: Adds `sendQuickRequestAction`, validating argument types/values before delegating to `postQuickRequest` (authorization and state remain enforced on the backend).
- **`src/components/adoption/chat-thread.tsx`**: Accepts optional `isOwner` and `sendQuickRequest` props (keeping existing callers backwards-compatible) and renders the three quick-request buttons only when `canSend && isOwner && sendQuickRequest`. Taps go through the existing `settle(...)` handler so `201` appends without advancing the polling cursor and `409` refreshes the page.
- **`src/app/requests/[id]/page.tsx`**: Passes `isOwner={conversation.role === "owner"}` and `sendQuickRequest={sendQuickRequestAction}` into `ChatThread`.

## Alternatives Considered

### Option A: Frontend-only pre-filled text sent to `POST /applications/{id}/messages`

- **Pros:** No new backend endpoint or domain method.
- **Cons:** Cannot enforce the owner-only restriction or canonical prompt strings on the API—an adopter could send the same text via the UI or API, and clients could submit arbitrary wording while claiming it was a quick request.

### Option C: New `MessageKind` enum value (e.g., `quick_request`) with a DB migration

- **Pros:** Distinguishes quick requests from typed messages at the schema level (e.g., for custom styling or analytics).
- **Cons:** Requires an Alembic migration altering `messages_content_check` (`0015_message_files.py`), plus changes across `Message`, `MessageView`, `ConversationSummary`, live notices, and frontend rendering—none of which US-23 requires.

## Consequences

- **No schema or read-path changes:** Existing `messages` rows, `ConversationSummary` previews, notification handlers, Ably `message.posted` notices (no message body in payload), and chat rendering work unchanged.
- **Server-enforced rules:** Owner-only authorization, allowed `kind` values, canonical message text, and `accepted`-only gating live in the backend domain layer rather than only in the UI.
- **No distinct stored message type:** Quick requests are indistinguishable from typed messages with identical text in PostgreSQL (`kind = 'text'`). If future stories need dedicated styling, filtering, or analytics for quick requests, a follow-up migration can introduce a column or `MessageKind` value without changing the endpoint contract.
- **Dual prompt metadata:** The frontend holds button labels in `QUICK_REQUEST_OPTIONS` while the backend holds the sent sentence strings in `QuickRequestKind.message_body`; the `kind` keys must stay aligned between both layers.

## Verification

- Backend acceptance tests: `patas-backend/tests/acceptance/test_at_44_owner_quick_requests.py` covers sending all three kinds (persistence, reload readback, live notice), adopter `403`, outsider `404`, `open` and ended (`declined`, `withdrawn`, `adopted`) `409` refusals, and unknown `kind` `422`.
- Frontend unit tests: `patas-frontend/tests/unit/lib/quick-requests.test.ts` covers `isQuickRequestKind` and `postQuickRequest` response/error mapping.
- Manual browser verification across owner and adopter sessions covers button visibility, persistence, `/conversations` preview, notifications, and hiding the buttons once the request ends.
