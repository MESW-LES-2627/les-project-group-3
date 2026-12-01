# ADR 0034: The Matchmaker quiz for visitors

| | |
| :-- | :-- |
| **Status** | Proposed |
| **Date** | 2026-11-30 |
| **Scope** | US-31 (#123); AT-35 (#141) |
| **Related** | [0005-fetch-animal-data](0005-fetch-animal-data.md), [0007-ui-improvements](0007-ui-improvements.md), [0008-matchmaker-profile](0008-matchmaker-profile.md), [0009-matchmaker-profile-page](0009-matchmaker-profile-page.md), [0013-compatibility-scoring](0013-compatibility-scoring.md), [0026-matchmaker-swiping](0026-matchmaker-swiping.md), [0033-district-in-the-matchmaker](0033-district-in-the-matchmaker.md) |

## Context

A visitor wants to see which animals fit their home before deciding to register.
The [Glossary](../../domain/Glossary.md) and the [MVP](../../product/MVP.md) already
say a visitor's quiz answers are "kept only for the session", and ADR 0008 left the
visitor quiz for later. AT-35 asks that the animal page shows a visitor the fit and
why, that the answers last while the visitor stays on the site and are gone once the
session ends, and that they are never saved on the server.

Until now every route that scores (`GET /animals/{id}/compatibility`, the swipe feed
of ADR 0026 and adoption requests) needs a login and reads the caller's saved
`MatchmakerProfile`. The compatibility code never reads the profile's `user_id`: it
scores seven answers. The browser never calls FastAPI directly (ADR 0005); the
animal page is rendered by server components.

## Decisions

1. **`MatchmakerAnswers` is what the strategies score; a `MatchmakerProfile` is those
   answers plus their owner** (`models/matchmaker_profile/matchmaker_profile.py`).
   `MatchmakerAnswers` holds the seven answers, their invariants (every answer
   required, enums on their scale, real booleans) and `space_offered`.
   `MatchmakerProfile(MatchmakerAnswers)` adds `user_id` and the optional district of
   [0033-district-in-the-matchmaker](0033-district-in-the-matchmaker.md), which only
   orders the swipe feed, so a visitor has none. The strategy, the fit
   graph, its dimensions, interactions and rules (`models/compatibility/`) now take
   `MatchmakerAnswers`, in their annotations only, so a visitor's answers and a saved
   profile go through one scoring path. The error keeps its name,
   `InvalidMatchmakerProfile`, to avoid renaming it everywhere. Neither class is
   frozen: a dataclass cannot mix frozen and non-frozen in one hierarchy, and
   `MatchmakerProfile` was not frozen.
2. **A public `POST /animals/{animal_id}/compatibility/preview?mode=loose|strict`**
   (`routers/compatibility.py`, `services/compatibility.py`). The body is the seven
   answers of `PUT /me/matchmaker-profile`, validated by
   `PreviewCompatibilityRequest`, a subclass of `SaveMatchmakerProfileRequest`, so the
   checks are the same by construction and the operation has its own OpenAPI schema.
   The response is the one of `GET /animals/{id}/compatibility` (`mode`, `score`,
   `is_compatible`, `reasons`), with the same strategies and modes, loose by default.
   There is no login dependency: no token is needed, one that is sent is ignored, and
   no user is provisioned. `CompatibilityService.preview` opens a plain session,
   reads only the animal and closes it before scoring; nothing is written. An unknown
   or unpublished animal is 404 `Animal not found`, like the signed-in endpoint (the
   rule lives once, in `_published_animal`); invalid or missing answers and an
   unknown mode are 422. It is never 401, 403 or 409. A 200 means a computation, not
   a creation.
3. **The answers live in a browser session cookie, `patas_visitor_answers`.**
   `src/lib/visitor-answers.ts` owns its format and options and
   `src/lib/visitor-answers-api.ts` reads and writes it. It holds only the seven
   answers as JSON, is `httpOnly`, `SameSite=Lax`, path `/`, and has no `Expires` or
   `Max-Age`, so it ends with the browser session. It is `Secure` when the site's own
   URL (`BETTER_AUTH_URL`) is https, which is how Better Auth decides for its own
   cookie; the Docker setup serves plain http on localhost, where a `Secure` cookie
   can be dropped. Only the Server Actions `saveVisitorAnswersAction` and
   `clearVisitorAnswersAction` (`src/app/matchmaker/actions.ts`) set and clear it.
   Logging out (`src/components/logout-button.tsx`) clears it too, before signing
   out, so on a shared browser answers given before logging in do not reach the
   next person.
   Server components read it, and `visitorFitAction` (`src/app/animals/[id]/actions.ts`)
   sends the answers to the preview endpoint through `getVisitorFit`
   (`src/lib/compatibility-api.ts`), without a token. Every read checks the cookie
   with `isMatchmakerAnswers`; a malformed cookie counts as no answers.
4. **The pages.**
   * `/matchmaker` (`src/app/matchmaker/page.tsx`) is open to visitors. Its profile
     tab shows the same `MatchmakerProfileForm` with the visitor actions, the visitor
     wording and a note that the answers stay only in this browser and are not
     saved, with a link to register. Its Swipe and Saved tabs ask a visitor to log
     in or register. The visitor form does not show the district select
     (`askDistrict={false}`), and the visitor's answers carry no district.
   * The form, `SaveBar`, `DeleteProfile` and the save Server Actions take every
     text about keeping or removing the answers from a `FormWording`
     (`src/lib/matchmaker-profile.ts`): `PROFILE_WORDING` keeps today's texts and
     `VISITOR_WORDING` never says "saved" or "saving"; a unit test checks both. The
     summary panel's "Your profile" heading is shared.
   * On an animal page (`src/components/compatibility/fit-section.tsx`), a visitor
     with answers gets the same fit card (score, reasons, strict or loose) as a
     signed-in user; a visitor without answers is invited to take the quiz, or to
     log in.
   * The header (`src/components/site-header.tsx`) shows the Matchmaker link to
     visitors from the `sm` breakpoint up. On a phone a third item would push the
     row past the screen, and every animal page already links to the quiz.
   * Signed-in users are unchanged, and a visitor cookie is ignored while signed in:
     both pages check the session first.

No migration: nothing new is stored.

## Alternatives considered

* **Composition** (`profile.answers.housing`) instead of inheritance. It would change
  every `profile.<answer>` access: the repository, the routers, `ProfileSnapshot.of`,
  the adoption service and the demo data. With inheritance every caller stays as it
  is, and the substitution holds: wherever answers are expected, a saved profile
  works.
* **sessionStorage** in the browser. Server components render the animal page and
  ADR 0005 keeps the browser from calling FastAPI, so the server would never see the
  answers.
* **A GET with the answers in the query string.** The answers are personal data and
  would end up in URLs and access logs; a GET with a body is non-standard.

## Pending team agreement

`AGENTS.md` section 6 asks for business rules to be agreed with the team before they
are implemented. The code already follows these proposals:

* The session cookie as the storage. Browsers that restore the previous session
  ("continue where you left off") may keep it after a restart.
* A public, unauthenticated scoring endpoint with no rate limit yet (#110 covers the
  public endpoints).
* A visitor's answers are not carried into a new account on register.
* No swipe feed or saved list for visitors; those tabs ask the visitor to log in.
* The visitor cookie is cleared on logout, so one person's answers do not reach the
  next on a shared browser. It is not cleared on login: it is ignored while signed
  in, and keeping it leaves room to carry the answers into the account later. A
  visitor who never logs in and leaves the browser open still leaves their answers
  to the next person, as with any session cookie.
* Showing the Matchmaker link in the header to visitors.
* Visitors get the same default mode (loose) and the same strict or loose choice as
  signed-in users.
* The visitor wording, all placeholders:
  * the note "Your answers stay only in this browser and are forgotten when you
    close it. Nothing is saved on our servers. Create an account to keep them.";
  * the profile tab's description "Answer a few questions and see how well each
    animal fits your home. No account needed.";
  * the form: "Use these answers", "Updating…", "Answers kept for this visit",
    "These answers are in use", "You have changes not in use yet", "Please answer
    every question first.", "Answers cleared", and "Clear my answers" with its
    confirmation;
  * the summary panel's "Your profile" heading, which visitors also see;
  * the Swipe and Saved prompt "Log in to swipe and save animals", "Your swipes and
    saved animals are kept in your account." and its "Join Patas" button;
  * the animal-page prompt "Answer the Matchmaker quiz to see how well {name} fits
    your home. No account needed. Log in if you already have one.";
  * the fit card's "your Matchmaker profile" and "Go to my profile" texts, which
    visitors also see.

## Consequences

* (+) The answers never reach the database: AT-35 compares every table before and
  after the preview calls.
* (+) One scoring path for users and visitors; a unit test fails if scoring ever needs
  a user id.
* (+) Signed-in users see and hear the same texts as before; a unit test pins
  `PROFILE_WORDING` to them.
* (−) Logging out now makes one more request, to clear the visitor cookie.
* (−) Anyone can score arbitrary answers against a published animal. This exposes only
  the animal fields the public animal page already shows.
* (−) The cookie travels with every request to the site, about 150 bytes.
* (−) `routers/compatibility.py` imports the request model from
  `routers/matchmaker_profile.py`, so the two routers share it.
* (−) `MatchmakerProfile`'s fields are now the seven answers, then `user_id`. Every
  construction uses keywords; a positional one would break.
* `ProfileSnapshot` and the adoption service could also take `MatchmakerAnswers`
  instead of building a `MatchmakerProfile` to score; that is left as a follow-up.
* No migration, so revision `0015`, also used by other branches, is not taken here
  and there is nothing to renumber.
