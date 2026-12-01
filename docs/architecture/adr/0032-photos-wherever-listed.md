# ADR 0032: The animal's photo wherever it is listed

| | |
| :-- | :-- |
| **Status** | Proposed |
| **Date** | 2026-11-27 |
| **Scope** | US-30 (#122); AT-34 (#140) |
| **Related** | [0014-editing-an-animal](0014-editing-an-animal.md), [0015-public-animal-profile-page](0015-public-animal-profile-page.md), [0020-seeing-and-withdrawing-my-requests](0020-seeing-and-withdrawing-my-requests.md), [0025-quality-and-clean-up](0025-quality-and-clean-up.md), [0026-matchmaker-swiping](0026-matchmaker-swiping.md) |

## Context

Only the catalog and the animal page showed photos. The Matchmaker feed, the saved
animals, My animals and both request lists showed a name alone. AT-34 asks for the
photo in all of them, the same placeholder when there is none, and the photo to
open the animal's profile. The swipe card is dragged with the pointer, and a press
on a link used to cancel the drag. The profile page was a 404 for an unpublished
animal, even for its owner, who reaches it from My animals.

## Decisions

1. **The first photo stands for the animal.** `Animal.cover_photo_url` is the first
   of `photo_urls`, or none. The request lists read their rows with SQL, so they
   use the same rule through `cover_photo()`.
2. **Lists get one field, not the whole list.** `photo_url` on the swipe feed, the
   saved list and `AnimalResponse` (catalog, My animals); `animal_photo_url` on
   both request lists, next to `animal_name`. Null when the animal has no photo.
   `photo_urls` stays on `AnimalResponse` for the profile page.
3. **One component, `AnimalPhoto`**, shows the photo or the placeholder: a paw and
   "No photo yet". It is the catalog's placeholder too, so it is the same
   everywhere. With a link, the link's name is "Open {name}'s profile".
4. **On the swipe card, a tap opens and a drag swipes.** A press becomes a drag
   only after moving more than 8 px; the card captures the pointer then, not on
   press, so a tap's click still reaches the photo's link, and the click that ends
   a drag goes to the card, which opens nothing (checked in Chrome, Firefox and
   WebKit). Saving or passing still needs 90 px. Both numbers live in
   `src/lib/matchmaker-swipes.ts`.
5. **The owner can open an unpublished animal's page.** This amends ADR 0015
   decision 2. When `GET /animals/{id}` is a 404, the page asks
   `GET /me/animals/{id}` (ADR 0014) with the signed-in user's token, and shows
   the animal with a note that only the owner sees it. Everyone else still gets
   not-found. The backend does not change.

## Consequences

* (+) Every list recognises an animal by its photo, and the "first photo" rule is
  in one place.
* (+) The owner's photo links never lead to not-found.
* (−) The backend and frontend must be deployed together: the lists now read
  `photo_url` and `animal_photo_url`.
* (−) An adopter's link to an animal that was unpublished later is still a
  not-found, as the name link already was.
* (−) The component and the drag are checked in the browser, not by Vitest
  (TESTING.md); the tap and drag thresholds are.
