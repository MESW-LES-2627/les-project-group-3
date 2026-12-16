# Adoption Pipeline

> **Status: Proposed.** Awaiting team alignment (`AGENTS.md` §6). Open decisions are listed in [section 10](#10-open-decisions).
>
> This document replaces `StateMachines.md`, which described the long-term [Vision](../archive/Vision.md) (associations, fostering, location, wishlist, verification). It can still be read in the git history.
>
> **Iteration 2:** the trial (`InTrial`) is deferred, and the chat opens when a request is accepted. Both are proposals for the team (decisions D2 and D8). The implementation is described in [ADR 0017](../architecture/adr/0017-adoption-base.md).

## 1. Why

* `StateMachines.md` was written for the Vision. The [MVP](../product/MVP.md) dropped most of its machines (associations, location, fostering, wishlist, verification).
* The adoption application (8 states: `Submitted`, `Screening`, `Interview`, `OnHold`, ...) was modelled on a shelter, where staff screen and interview applicants. In the MVP's peer-to-peer marketplace there is no staff. Owner and applicant got to know each other **off the platform**, after contact details were revealed at `Interview`. Chat was deferred.
* **Goal:** the whole adoption happens inside Patas. The pipeline stays small, and **the conversation is the screening**: the owner gets to know the applicant by talking and seeing photos of the home, not by reading a long form.

## 2. The Journey

| # | Step | What happens |
| :-: | :-- | :-- |
| 1 | **Discover** | Catalog, Matchmaker score, animal profile |
| 2 | **Request** | The applicant sends a request with a note. Their Matchmaker answers are copied onto it. The application is `Open`. |
| 3 | **Accept** | The owner picks one applicant and the animal becomes `Reserved` |
| 4 | **Get to know** | Chat with the accepted applicant, photos of the home, request cards from the owner, guidelines panel ([section 6](#6-the-conversation), [decision D8](#10-open-decisions)) |
| 5 | **Meet and hand over** | Arranged in the chat |
| 6 | **Adopted** | Both sides confirm the handover ([section 8](#8-handover)) |

## 3. Adoption Application

```mermaid
stateDiagram-v2
    [*] --> Open : Applicant sends a request

    Open --> Accepted : Owner accepts (animal reserved)
    Accepted --> Adopted : Owner and applicant confirm handover

    Open --> Declined : Owner declines
    Accepted --> Declined : Owner changes their mind

    Open --> Withdrawn : Applicant withdraws
    Accepted --> Withdrawn : Applicant withdraws

    Open --> Closed : Animal adopted by someone else or unpublished

    Adopted --> [*]
    Declined --> [*]
    Withdrawn --> [*]
    Closed --> [*]
```

Rules:

* **Several applicants can be `Open` for the same animal** at the same time (D3). The owner decides from each request's note and Matchmaker answers.
* **At most one application per animal** can be `Accepted`. While the animal is reserved, the other `Open` applications stay open but cannot be accepted. Reservation is enforced by the animal's status, so no `OnHold` state is needed. Accepting while the animal is reserved is refused (409 `animal_not_available`) and changes nothing.
* An applicant has at most one active application (`Open`, `Accepted`) per animal.
* An owner cannot apply to their own animal.
* New requests are accepted only while the animal is `Available`.
* Every transition creates a `StatusChange` entry (the Adoption Tracker timeline) and a system message in the conversation. Who gets a notification for each one is in section 5.

## 4. Animal Adoption Status (MVP)

```mermaid
stateDiagram-v2
    [*] --> Available : Animal published

    Available --> Unavailable : Owner pauses the listing (medical/behavioural)
    Unavailable --> Available : Owner republishes

    Available --> Reserved : An application is accepted
    Reserved --> Available : Accepted application declined or withdrawn

    Reserved --> Adopted : Handover confirmed

    Adopted --> [*]
```

* `Adopted` is final for the listing in the MVP (D5).
* Only an `Available` animal can be paused (unpublished). A `Reserved` or `Adopted` one cannot (D9).
* Republishing returns it to `Available`. The applications closed by unpublishing stay `Closed`, and their applicants can apply again.
* There is no location dimension (see ADR 0004): the animal is with the adopter when it is `Adopted`.

## 5. Cross-Aggregate Rules

`Animal` and `AdoptionApplication` are separate aggregates. They are coordinated through domain events: handlers run in the use case's transaction, and announcements (chat, email) run after the commit ([ADR 0017](../architecture/adr/0017-adoption-base.md)); in-app notifications are written in the transaction ([ADR 0035](../architecture/adr/0035-notifications.md)).

| Event | Reaction |
| :-- | :-- |
| Application `Accepted` | Animal `Available → Reserved` |
| Accepted application `Declined` / `Withdrawn` | Animal `Reserved → Available`; the other `Open` applications can be accepted again |
| Adoption confirmed | Animal `→ Adopted`; all other `Open` applications `→ Closed` |
| Animal unpublished (only while `Available`) | All `Open` applications `→ Closed` |
| Any application transition | `StatusChange` entry, system message in the chat |
| Application submitted | Notification to the owner ([ADR 0035](../architecture/adr/0035-notifications.md)) |
| Application `Accepted` / `Declined` | Notification to the applicant ([ADR 0035](../architecture/adr/0035-notifications.md)) |
| Application `Withdrawn` | Notification to the owner ([ADR 0045](../architecture/adr/0045-notifications-when-a-request-ends.md)) |
| Open application `Closed` (adopted by someone else, unpublished, or listing removed by an administrator) | Notification to the applicant ([ADR 0045](../architecture/adr/0045-notifications-when-a-request-ends.md)) |
| First handover confirmation | Notification to the other side ([ADR 0045](../architecture/adr/0045-notifications-when-a-request-ends.md)) |
| Adoption confirmed | Notification to both sides ([ADR 0045](../architecture/adr/0045-notifications-when-a-request-ends.md)) |
| Application removed by an administrator | No notification ([ADR 0045](../architecture/adr/0045-notifications-when-a-request-ends.md)) |
| Message posted | Notification to the other participant |

The notifications above are in-app; which of them also send an email is US-33's to decide.

## 6. The Conversation

Each application has exactly **one conversation**. There are no free direct messages between users.

* **Participants:** the applicant and the animal's owner. Nobody else can read or post.
* **Lifetime:** opens when the application is accepted (D8); becomes read-only when the application reaches a final state (`Adopted`, `Declined`, `Withdrawn`, `Closed`).
* **Message kinds:**
  * *Text*
  * *Photo or PDF document* (see [section 7](#7-photos-and-documents))
  * *Request card*: sent by the owner with one tap, answered by the applicant. Initial set: "Send photos of your home", "Send photos of your other pets", "Propose a time to meet" (date, time and place).
  * *System message*: Matchmaker profile card at the start, status changes, handover confirmations.
* **Guidelines panel** next to the chat, advisory only, never blocking: suggested questions for the owner (who lives in the home, outdoor space, hours alone, experience), safety tips (meet in a public place first) and the platform rule that **adoption is not a sale**.
* **Report** on any message, handled by moderation (A7).
* **Contact details are never shown by the platform.** Everything needed happens in the conversation.
* **Built so far (US-21, ADR 0029; US-22, ADR 0030):** text, photos and PDF documents. Request cards (US-23) and system messages do not exist yet; the status shows in the page's header.
* **Private log (US-38, ADR 0036):** below the conversation, each side keeps its own dated notes and reminders. Only the author sees them; they change only while the application is `Accepted`.

## 7. Photos and documents

* Visible **only to the two participants** of the conversation. No public URLs: files are served by Patas after an authorization check (ADR 0030).
* On upload: allowed types JPEG, PNG, WebP and **PDF**; at most 4 MB; a photo is re-encoded and **EXIF metadata is removed** (phone photos carry GPS coordinates, which would reveal the applicant's address); a PDF is kept as it is.
* When the application ends without an adoption, its files no longer open for either side; after an adoption they stay (the new owner keeps the vaccination record).
* Kept for a limited time after the application closes (D6), then deleted (GDPR data minimisation) (not built yet: files are blocked, not deleted).
* Stored in the same storage as the animal photos (storage ADR, iteration 2).

## 8. Handover

While the application is `Accepted`, the conversation shows a **handover checklist** (advisory):

* Vaccination booklet handed over
* Microchip ownership transferred in SIAC
* Notes on food, habits and routines
* Acknowledgement of the adoption terms (adoption, not sale). Not a legal contract (out of scope).

The adoption is completed only when **both** sides confirm: the owner ("I handed over the animal") and the applicant ("I received the animal"). Each side confirms once, and the second confirmation completes the adoption (D10).

## 9. Implementation Notes

The adoption base is implemented and explained in [ADR 0017](../architecture/adr/0017-adoption-base.md). In short:

* **State pattern:** one class per application status (`OpenState`, `AcceptedState`, `DeclinedState`, `WithdrawnState`, `ClosedState`, `AdoptedState`) exposing `accept()`, `decline()`, `withdraw()`, `confirm_handover()` and `close()`. An invalid operation raises `InvalidTransition`. The animal has guarded methods instead (`reserve()`, `release()`, `mark_adopted()`).
* **Domain events:** aggregates record events (`ApplicationSubmitted`, `ApplicationAccepted`, `ApplicationDeclined`, `ApplicationWithdrawn`, `ApplicationAdopted`, `ApplicationClosed`, `AnimalUnpublished`). A dispatcher runs the in-transaction handlers, which include writing the in-app notifications ([ADR 0035](../architecture/adr/0035-notifications.md)), and, after the commit, the announcements (system messages, chat pushes).
* **Chat transport:** Ably, one channel per person (`user:<id>`), published by an after-commit handler. The notices carry ids and names, never the text, which the page fetches from Patas. See [ADR 0029](../architecture/adr/0029-chat.md).

## 10. Open Decisions

| ID | Question | Proposal |
| :-- | :-- | :-- |
| D1 | Replace the 8-state application machine with this one? | Yes |
| D2 | Keep the optional trial (`InTrial`) or drop it? | Dropped for iteration 2, deferred (not rejected). Adding it later is a new state in both machines and a value in the `adoption_status` enum. |
| D3 | Several applicants `Open` for the same animal at once? | Yes, only one `Accepted` |
| D4 | Can the owner make a request card mandatory before accepting (e.g. home photos)? | No, advisory only |
| D5 | Is `Adopted` final, or can an adopted animal be returned to the same listing? | Final in the MVP |
| D6 | How long are conversation photos kept after the application closes? | To decide (e.g. 30 days) |
| D7 | Chat transport | Ably, one channel per person ([ADR 0029](../architecture/adr/0029-chat.md)), pending team agreement |
| D8 | When does the conversation open? | When the request is accepted: the owner talks to that one applicant, then confirms the handover or declines. (Earlier text: at the request.) |
| D9 | Can the owner unpublish an animal that is `Reserved` or `Adopted`? | No. A reserved animal must first have its accepted request declined or withdrawn. |
| D10 | How is the handover confirmed? | Each side confirms once; the second confirmation adopts. Until then the owner can still decline (US-16) and the applicant can still withdraw: one confirmation blocks neither, and it stays on the request if one of them happens. Only the completed adoption is final. Proposal for the team. |
| D11 | Can the system close an `Accepted` request? | No (a consequence of D9). Only an `Open` request is closed. |

## 11. Impact on Other Documents

* `StateMachines.md`: **removed** (git history).
* [MVP](../product/MVP.md): already lists the chat-based adoption; adjust it if the team changes this proposal.
