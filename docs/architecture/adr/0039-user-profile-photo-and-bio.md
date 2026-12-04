# ADR 0039: User profile photo and short description

| | |
| :-- | :-- |
| **Status** | Accepted |
| **Date** | 2026-12-02 |
| **Scope** | US-28 (#120), AT-29 (#135) |
| **Related** | [0024-usernames](0024-usernames.md), [0032-photos-wherever-listed](0032-photos-wherever-listed.md) |

## Context

Registered users want to add a profile photo and a short description so animal
owners reviewing adoption requests can tell who is asking alongside their
Matchmaker profile. Non-image files must be refused as profile photos, and
changes or removals must be visible immediately to owners who received requests
from that user.

## Decisions

1. **Shared R2 photo storage service (`services/storage.py`).** Extracts the
   presigned-URL generation, image MIME allowlist (`image/jpeg`, `image/png`,
   `image/webp`), 5 MB size cap, and own-upload prefix verification out of
   `routers/animals.py` into `PhotoStorage`. Profile photos use the `users/{id}/`
   key prefix via `POST /me/photo/presigned-url` and Next.js proxy
   `POST /api/uploads/profile-photo`.
2. **Non-image rejection at both boundaries.** `POST /me/photo/presigned-url`
   refuses non-image MIME types with `422`, and `PATCH /me` verifies that any
   non-null `photo_url` starts with the caller's own `users/{id}/` upload prefix
   and ends with an allowed image extension (`.jpg`, `.png`, `.webp`).
3. **Database & domain invariants (`0022_add_user_profile_fields.py`).** Adds
   nullable `photo_url` and `bio` columns to `patas.users` with `CHECK`
   constraints enforcing non-blank values and a 500-character limit on `bio`.
   `User.change_bio` and `User.change_photo_url` trim input and normalize blank
   values to `None`.
4. **Explicit clearing via `model_fields_set` + `UNSET` sentinel.** `PATCH /me`
   distinguishes omitted fields (left unchanged, e.g., when registration claims
   a username) from explicit `null` or blank values (which clear the field).
5. **Live read on received requests.** `_SELECT_RECEIVED_BY_OWNER` reads
   `u.photo_url` and `u.bio` live through the existing `JOIN patas.users` (same
   as `applicant_name` and `applicant_username`), while `applicant_profile` stays
   snapshotted. Updating or removing a photo or description is immediately
   reflected in the owner's received requests.

## Consequences

* (+) One storage helper enforces upload size, MIME allowlist, and ownership
  consistently across animal and user photos.
* (+) Profile updates and removals propagate instantly to received requests
  without extra synchronization jobs.
* (+) Existing callers of `PATCH /me` (such as registration username claiming)
  cannot accidentally clear a user's photo or description.
* (−) Removing a photo clears the reference in `patas.users` without deleting
  the underlying object from R2 (same trade-off as animal photo removal).
