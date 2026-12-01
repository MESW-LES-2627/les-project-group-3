# ADR 0033: The adopter's district in the Matchmaker

| | |
| :-- | :-- |
| **Status** | Proposed |
| **Date** | 2026-11-30 |
| **Scope** | US-29 (#121); AT-33 (#139) |
| **Related** | [0008-matchmaker-profile](0008-matchmaker-profile.md), [0009-matchmaker-profile-page](0009-matchmaker-profile-page.md), [0011-animal-match-profile](0011-animal-match-profile.md), [0013-compatibility-scoring](0013-compatibility-scoring.md), [0016-catalog-filters](0016-catalog-filters.md), [0017-adoption-base](0017-adoption-base.md), [0026-matchmaker-swiping](0026-matchmaker-swiping.md) |

## Context

The swipe feed and the saved list rank animals by fit only, with the loose match
(ADR 0026). US-29 lets an adopter add their district so that, in a loose match,
animals near them come first. An animal already has an optional district from a
fixed list (`patas.district`, ADR 0016). AT-33 also asks that the strict match
ignore the district, that a profile without one works as before, and that nobody
else sees it. ADR 0008 made every answer required and the profile response the
seven answers only.

## Decisions

1. **The district only breaks ties.** In the swipe feed and the saved list, both
   loose, the sort key is `(not is_compatible, -score, not near, animal id)`, built
   by `rank_for(adopter)` in `services/matchmaker_swipes.py`.
   `MatchmakerProfile.is_near(district)` is true only when both districts are known
   and equal; it reads `Animal.district`, not the match profile. Scores, the
   strategies, `CompatibilityService` and the scoring of ADR 0013 do not change, so
   a score means the same with or without a district. The district is therefore the
   one adopter answer with no counterpart in `AnimalMatchProfile`, and the contract
   test of ADR 0011 decision 7 leaves it out.
2. **The strict match ignores the district.** The strict mode exists only in the
   fit of one animal, `GET /animals/{id}/compatibility`, which never reads the
   district. AT-33 checks that the strict and the loose fit there are each
   unchanged after a district is saved.
3. **Nearness is not shown.** No badge, label or new field: `SwipeAnimalResponse`
   is unchanged, and only the order changes.
4. **Ordering stays within the sample.** The feed still ranks a random sample of up
   to 100 animals (ADR 0026 decision 1); the SQL does not prefer the adopter's
   district. ADR 0026 is unchanged.
5. **The district is optional, and a save replaces it too.** Migration `0016` adds a
   nullable `district` column to `patas.matchmaker_profiles`. In
   `PUT /me/matchmaker-profile` the `district` is a district or null, and leaving it
   out saves null, because a `PUT` replaces the whole profile (ADR 0008 decision 8).
   `GET` and `PUT` always return `district`, null when unset. An unknown value is a
   422, and the domain raises `InvalidMatchmakerProfile` for it. In the form it is
   one select, "Not specified" by default, that does not count towards a complete
   profile and is labelled private (an exception to ADR 0009 decisions 5 and 9,
   which cover the seven answers).
6. **One district vocabulary.** The profile uses the animal's `District` enum from
   `patas_backend.models.animal`, as it already does `AnimalSize`, and the column
   reuses the `patas.district` type from migration `0006`; the downgrade drops
   only the column. The frontend derives `District` and `isDistrict` from
   `DISTRICT_OPTIONS` in `lib/animal-profile.ts`.
7. **The district stays with its adopter.** Only `/me/matchmaker-profile` returns
   it. `ProfileSnapshot` does not copy it, so the `applicant_profile` an owner sees
   on a request has no district, and no fit reason or `compatibility_concerns`
   mentions it. In the frontend, `MatchmakerAnswers` stays the seven answers an
   owner may see (it also types `applicant_profile`), and
   `MatchmakerProfile = MatchmakerAnswers & { district }` is the adopter's own
   profile.

## Consequences

* (+) A nearby animal never outranks a better fit, and the score and its reasons
  mean what they meant before.
* (+) A profile saved before this change has a null district and is ranked as
  before; an equal fit falls back to the animal's id.
* (+) The owner's view of a request cannot leak the district: the snapshot has no
  field for it.
* (−) A better fit elsewhere always comes before a nearby one, even when the
  difference is one point. An adopter who cares more about distance cannot say so.
* (−) Nearness is batch-local: a nearby animal outside the random sample of 100 is
  not found first, and a later batch may hold a nearby animal that ties with one
  already shown.
* (−) Near means the same district only: an animal in a neighbouring district is
  ranked like one in Madeira.
* (−) The backend and frontend must be deployed together: the frontend rejects a
  profile response without `district`.
* (−) Migration `0016` is also used by US-32 (#124). Whichever of the two merges
  second renumbers its revision to `0017` and its `down_revision` to `0016`.
