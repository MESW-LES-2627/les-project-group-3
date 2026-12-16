# ADR 0045: Notifications when a request ends or a handover is confirmed

| | |
| :-- | :-- |
| **Status** | Proposed |
| **Date** | 2026-12-14 |
| **Scope** | US-40 (#157); AT-38 (#156); US-41 (#158) |
| **Related** | [0035-notifications](0035-notifications.md) (this amends its decision 1 and settles its pending "which other events notify"), [0041-live-notifications](0041-live-notifications.md), [0017-adoption-base](0017-adoption-base.md), [0038-admin-listing-removal](0038-admin-listing-removal.md), [0042-admin-request-and-conversation-moderation](0042-admin-request-and-conversation-moderation.md), [0029-chat](0029-chat.md) (this adds a `request.changed` to its decision 4), [AdoptionPipeline](../../domain/AdoptionPipeline.md) |

## Context

US-32 (ADR 0035) notifies a new, accepted or declined request and a new message. A
request can also end because the applicant withdrew it, because the system closed it,
or because it ended in an adoption, and nobody is told. US-40 asks for those, and
US-41 asks that, during the handover, the side that has not confirmed yet is told when
the other side confirms. ADR 0035 listed these events as pending.

No event existed for a first handover confirmation: `AcceptedState.confirm_handover`
recorded nothing until both sides had confirmed.

## Decisions

1. **What notifies whom.**

   | What happened | Event | Kind | Who is told |
   | :-- | :-- | :-- | :-- |
   | The applicant withdrew an open or accepted request | `ApplicationWithdrawn` | `request_withdrawn` | the owner |
   | The system closed an open request | `ApplicationClosed` | `request_closed` | the applicant |
   | The second side confirmed the handover | `ApplicationAdopted` | `request_adopted` | the owner and the applicant |
   | The first side confirmed the handover | `HandoverConfirmed` | `handover_confirmed` | the other side |

   A declined request keeps its `request_declined` (ADR 0035) and gets nothing more.
2. **An adoption is told to both sides.** The one who confirmed last acted, and is told
   too: AT-38 says "both get a notification that Rex was adopted", and US-41's last
   criterion expects that notification for both. This is the one exception to "the one
   who acted is never notified" (ADR 0035, decision 1), noted in
   `services/notification_handlers.py` and `services/live.py`. The title of US-40, "Be
   told when a request ends without me acting", does not match this for the second
   confirmer; the acceptance test wins.
3. **Every cause of closing notifies, administrator included.** `ApplicationClosed` is
   recorded by `OpenState.close`, which the adoption handlers call when the animal is
   adopted by someone else, unpublished, or removed by an administrator
   (`AnimalRemovedByAdmin`, ADR 0038). The applicant is told in each case: they did not
   act and lost the request. An administrator removing one request
   (`ApplicationRemovedByAdmin`, ADR 0042) is a different event and tells nobody here: the
   outcome of moderation is US-44's. Any future path that calls `application.close()`,
   such as closing a suspended user's requests (US-36), will notify the applicant too;
   that story must use another event if they should not be told.
4. **One kind per outcome, appended.** `NotificationKind` gets `request_withdrawn`,
   `request_closed`, `request_adopted` and `handover_confirmed`, in that order, after the
   four of ADR 0035. Migration `0024` adds them to `patas.notification_kind` in the same
   order (the enum test compares the order). Its downgrade deletes the notifications of
   those kinds and, as `0021` does for `report_status`, rebuilds the type and the
   partial index that compares with it (the unread-message index of `0017`). One
   `request_closed` covers every cause, because `ApplicationClosed` carries none; its
   text says the animal "is no longer available", which is true for all of them.
5. **A new domain event for the first confirmation (State pattern).**
   `HandoverConfirmed(application_id, animal_id, confirmed_by)`
   (`models/adoption/events.py`) is recorded by `AcceptedState.confirm_handover` only
   when the confirmation does not complete the adoption. The second confirmation
   records only `ApplicationAdopted`, so the first side never gets "the other side
   confirmed" (US-41, last criterion). The event names who confirmed because the use
   case dispatches before it saves: a handler reading the request could not see the new
   confirmation time. The recipient is `AdoptionApplication.other_side(confirmed_by)`.
6. **Four more in-transaction observers** in `services/notification_handlers.py`, as in
   ADR 0035, decision 3. The closed notifications of an adoption come from the existing
   cascade: `adopt_animal` closes the other open requests and returns their
   `ApplicationClosed` events, which the dispatcher handles in the same transaction.
7. **Live.** Each new notification is a `notification.created` notice with no more
   work (ADR 0041, decision 1). `HandoverConfirmed` also sends `request.changed` to both
   sides after the commit (`LiveAnnouncer.handover_confirmed`), so an open request page
   refreshes and shows that the other side confirmed. AT-24 now expects that notice
   before the adoption's.
8. **Where each kind leads.** All four go to the request page, `/requests/{id}`
   (`notificationHref`), which either side can open in any status
   (`GET /applications/{id}`), a closed or withdrawn request included. That page now
   shows `ConfirmHandoverButton` while the request is accepted and the viewer has not
   confirmed, or "Waiting for the owner/adopter to confirm" once they have
   (`handoverStep` in `src/lib/conversation.ts`). `confirmHandoverAction` also
   refreshes that page.
9. **No email for the new kinds.** US-33 (PR #180, ADR 0043, not on staging yet) sends
   an email only for the kinds in its map, and says a new kind sends no email until its
   own story adds one. When #180 merges, the four kinds are added to it as "no email",
   in whatever form it uses.

## Alternatives considered

* **Accepting one request closes the others** (AT-38 as first written: "When Ana
  accepts Carla's request, Bruno's other open request is closed"). It reverses a rule
  AT-17 tests (the others stay open, and can be accepted if the accepted one ends,
  AdoptionPipeline section 3). The team kept the rule and reworded the AT instead.
* **One closed kind per cause** (adopted by someone else, unpublished, removed). It
  needs a reason on `ApplicationClosed` or one event per cause, for a sentence the
  animal's status could later give.
* **Only the side that did not confirm last is told of the adoption**, following the
  US-40 title. AT-38 and US-41 both ask for both sides.
* **A recipient role in the notification, or one kind per side,** so the link could
  pick the Sent or Received tab. A confirm button on the request page is less change
  and matches "takes them to the request".
* **`by_owner: bool` on the event** instead of the user id: the handler would pick
  `owner_id` or `applicant_id` itself instead of reusing `other_side`.
* **Notify both sides when an administrator removes one request.** Left to US-44.

## Pending team agreement

* AT-38 scenario 2 reworded to "When Ana and Carla complete the adoption of Rex, Bruno's
  open request for Rex is closed and Bruno gets a notification" (decided by Matvii;
  João, who wrote AT-38, to confirm).
* Both sides told of the adoption (decision 2).
* An administrator's listing removal tells the applicants, and one request's removal
  tells nobody (decision 3); Diogo's US-44 should not add a second notification for the
  same applicant. Diogo to decide whether a suspension (US-36) closes requests through
  `close()`.
* The wording of the four texts.
* The "other side confirmed" notification stays unread after the adoption.
* Migration `0024` and this ADR's number: US-44 and US-36 append theirs after.

## Consequences

* (+) The adoption code gained one event; who is told stays in one module, and the
  unpublish and listing-removal paths needed no change to notify.
* (+) The applicant of a request closed by an adoption, an unpublish or an
  administrator is told, with one handler.
* (−) Applicants cannot tell from the notification why a request was closed.
* (−) Eight kinds are now kept in step by hand in `src/lib/notifications.ts`; the
  database enum is checked by a test.
* (−) One more live notice on the first confirmation.
* The automated part of AT-38 is
  `tests/acceptance/test_at_38_notifications_tell_when_a_request_ends.py`; US-41's
  criteria are in
  `tests/integration/notifications/test_us_41_told_when_the_other_side_confirms.py`,
  and the admin and duplicate cases of US-40 in
  `tests/integration/notifications/test_us_40_told_when_a_request_ends.py`. The bell,
  the list, where each kind leads and the confirm button on the request page are
  checked by hand in a browser.
