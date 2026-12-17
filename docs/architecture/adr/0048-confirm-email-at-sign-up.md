# ADR 0048: Confirming my email address at sign-up

| | |
| :-- | :-- |
| **Status** | Proposed |
| **Date** | 2026-12-14 |
| **Scope** | US-45 (#174) |
| **Related** | [0001-authentication](0001-authentication.md), [0024-usernames](0024-usernames.md) (this amends its decision 5: the chosen username is set after the address is confirmed), [0027-email-delivery](0027-email-delivery.md), [0028-password-reset](0028-password-reset.md), ADR 0043 "emails about my requests" (US-33, open PR #180), which leaves it to US-45 to make sure emails only go to confirmed addresses |

## Context

Until now an account could be used as soon as it was created, with any address typed
at sign-up. US-45 asks that a new account confirm its email address with a link, that
a lost or expired link can be replaced, and that an expired or used link is refused
with a clear message. US-33 (ADR 0043) sends emails about requests and says that,
until US-45, they go to the address given at sign-up, confirmed or not.

Better Auth (ADR 0001) already has email verification. In version 1.7.10 its link is
a signed token (HS256 with `BETTER_AUTH_SECRET`, holding the address), not a row in
`patas_auth.verification` like the password reset token. Every user row already has
`emailVerified`, `false` by default.

## Decisions

1. **Better Auth enforces it: no session before the address is confirmed.**
   `src/lib/auth.ts` sets `emailAndPassword.requireEmailVerification`, and
   `emailVerification` with `sendOnSignUp`, `sendOnSignIn` and
   `autoSignInAfterVerification`.
   * Sign-up answers without a session and emails a link.
   * Signing in with an unconfirmed address is refused (`403 EMAIL_NOT_VERIFIED`)
     and emails a new link; the login page says so.
   * Opening a valid link confirms the address and signs the person in.
   * The backend does not change. It creates `patas.users` rows only from a valid JWT
     (ADR 0024), and a JWT needs a session, so an unconfirmed account never reaches
     `patas.users`. It can own no animals and no requests, and it gets no
     notifications and no US-33 emails.
2. **The email goes through the backend, like the password reset.**
   `sendVerificationEmail` builds the email with `buildConfirmationEmail`
   (`src/lib/email-verification.ts`) and sends it with `deliverEmail` through the same
   `EmailSender` (ADR 0028): Mailpit locally, Brevo on staging.
3. **Every link ends on `/confirm-email`.** `toConfirmationLink` sets the callback of
   every emailed link to `/confirm-email`, whatever the request asked for (a blocked
   sign-in asks for nothing, and Better Auth would then use `/`). That page shows the
   result: confirmed, with a link to the catalog, or the refusal with a form to ask
   for a new link.
4. **A link is valid for 24 hours** (`CONFIRM_TOKEN_TTL_SECONDS`, injectable in
   `createAuth` as `confirmEmailTokenExpiresIn`, like `resetPasswordTokenExpiresIn`).
   An expired link comes back as `?error=TOKEN_EXPIRED` ("This confirmation link has
   expired"), a broken one as `INVALID_TOKEN` ("not valid").
5. **A used link is refused.** Better Auth keeps no record of a used token, and a link
   for an address that is already confirmed just goes on to its callback, as if it had
   worked. A `hooks.before` on `/verify-email` runs `UsedConfirmationLinkGuard`
   (`src/lib/confirmation-link-guard.ts`). When the token is valid and its address is
   already confirmed, it redirects to the callback with `?error=ALREADY_USED`, and no
   session is created. The page says "This confirmation link was already used: your
   email address is confirmed" and offers to log in. The guard only redirects to a
   path on this site, never to another host.
6. **Asking for a new link.** The "check your email" step after sign-up, the
   `/confirm-email` page and the login page (by trying to log in, or through its link)
   call Better Auth's `/send-verification-email`. It answers the same whether or not
   the address has an account waiting, and Better Auth limits it to 3 requests a
   minute per IP. Older links keep working until they expire: they are not stored, so
   they cannot be withdrawn.
7. **A new sign-up takes over an address that nobody has confirmed.** A `hooks.before`
   on `/sign-up/email` runs `SignUpTakeover` (`src/lib/sign-up-takeover.ts`). When the
   address already has an account that is not confirmed and was never signed in to,
   that account is deleted (`internalAdapter.deleteUser`) before Better Auth handles
   the sign-up, so the new sign-up creates the account, with its own password, and
   gets the link. The answer is the same as for any new sign-up.
   * Why: otherwise whoever registered the address first keeps the password they
     chose. The owner who signs up later gets the generic answer and their password is
     dropped, and the link they then ask for confirms the first account and signs them
     in to it, while the other person can still log in to it (account pre-hijacking).
   * Such an account holds nothing: it never had a session, so it never reached
     `patas.users`. If the new sign-up then fails (a password too short, say), the
     address is simply free again.
   * A confirmed account is never touched. Neither is an unconfirmed account with a
     session row: only accounts from before US-45 can have one, and decision 9
     confirms those.
8. **The username chosen at sign-up waits on the server until the account is
   confirmed.** There is no session at sign-up any more, so it cannot be set right
   after sign-up (ADR 0024, decision 5).
   * The register page still checks it first. It then sends it in the sign-up's
     callback (`/confirm-email?username=…`), the one part of the request Better Auth
     passes on. The same hook keeps it in Better Auth's verification table
     (`chosen-username:<address>`, for 7 days; `ChosenUsernames` in
     `src/lib/chosen-username.ts`), only when that sign-up creates the account. The
     emailed link does not carry it.
   * It is claimed once (read and deleted in one step), and only by the confirmed
     account of that address: on `/confirm-email` once a link has signed the person
     in, or at their next log-in when the link was opened elsewhere (another browser,
     or a mail scanner that opens links before the person does). Every link works for
     this: the first one, the one sent after a blocked log-in, or one asked for on
     the login page.
   * The page never reads a username from its own address, so a crafted
     `/confirm-email?username=…` link renames nobody.
   * If someone took the username in the meantime (up to days now, not seconds), the
     page or the login form says so and links to the profile, where another can be
     chosen.
9. **Existing accounts are confirmed once, by hand.** Accounts created before this
   change have `emailVerified = false` and would have to confirm their address at
   their next login. Alembic does not own `patas_auth` (its tables are Better
   Auth's), so this is a one-off SQL statement, run once per database right after
   this change is deployed, with the time of that deploy
   ([staging setup](../../staging_setup.md#6-confirm-existing-accounts-us-45)):

   ```sql
   UPDATE patas_auth."user" SET "emailVerified" = true
   WHERE "emailVerified" = false AND "createdAt" < '<time of the US-45 deploy, UTC>';
   ```

   An account created after the deploy is never confirmed by it, so it can be run
   again at any time. Sessions that already exist keep working, because Better Auth
   does not check `emailVerified` on a session.
10. **The dev scripts confirm their own users.** `pnpm seed:demo`, `pnpm seed:animals`
    and `pnpm smoke:auth` sign the same token with `BETTER_AUTH_SECRET`
    (`createEmailVerificationToken` from `better-auth/api`) and open
    `/api/auth/verify-email`, which confirms the address and returns the session
    cookie (`scripts/confirmed-session.mjs`). They go through the same endpoint as a
    person and need no database access. They default to Docker Compose's development
    secret.

## Alternatives considered

* **Let unconfirmed people sign in and block them in the backend** (an
  `emailVerified` claim in the JWT and a check on every route). That changes ADR 0024
  and every route, and the native gate already keeps them out of `patas.users`.
* **Carry the username in the emailed link and claim it with a session less than 10
  minutes old** (the first version of this change). Anyone who had logged in during
  the last 10 minutes could be renamed by a crafted link, and the links sent after a
  blocked log-in or asked for on the login page had no username.
* **A Better Auth `additionalFields` column for the username**, claimed by the
  backend. It needs a change to the `patas_auth` schema and to the JWT for a value
  used once.
* **Keep the first account and point people who sign up again to "reset your
  password"**, which replaces the unknown password. Their own password would still be
  dropped without a word, and the "send me a new link" button would still confirm the
  other person's account.
* **Treat a used link as a success** (Better Auth's behaviour). The story asks for it
  to be refused.
* **Confirm existing accounts in an Alembic migration.** Alembic would then write to
  Better Auth's schema, which ADR 0001 keeps separate.
* **Mark the seed users confirmed with SQL.** The seed would need the database URL
  and would skip the endpoint that real people use.

## Pending team agreement

* A link valid for 24 hours, and older links staying valid after a new one is sent.
* Logging in with an unconfirmed address sends a new link each time.
* A new sign-up taking over an address nobody has confirmed (decision 7).
* The chosen username waiting on the server for 7 days, and being claimed at log-in
  too (decision 8). The plan had it travel in the link; that left the gaps listed
  under the alternatives.
* The wording of the refusals, and "already used" offering to log in rather than
  being shown as an error.
* No "you already have an account" email when someone signs up with a confirmed
  address (Better Auth's `onExistingUserSignUp` could send one).

## Consequences

* (+) An address must be confirmed before the account can do anything, so requests,
  notifications and US-33's emails only reach confirmed addresses, apart from the
  accounts confirmed by hand in decision 9.
* (+) `tests/acceptance/test_us_45_confirm_my_email_address.test.ts` drives Better
  Auth's real handler against PostgreSQL. It covers the email at sign-up, confirming
  and signing in, a new link after a lost one, the 24 hours (by moving the clock, as
  the token has no row), the expired, used and tampered links, the sign-up with a
  confirmed address, the takeover of an unconfirmed one and the username claimed
  through each kind of link. The rules in `src/lib` have unit tests.
* (−) Signing up with an address that already has a confirmed account answers like a
  new sign-up and sends nothing. The register page cannot say "already in use" any
  more; it says that nothing was sent if there is already an account, and points to
  log in or reset the password.
* (−) Someone who never signs up can still receive the email of a sign-up made with
  their address by someone else. If they open its link, they confirm that account and
  are signed in to it. The email says to ignore it if they did not create an account.
* (−) Until the statement in decision 9 runs, an account from before US-45 that has
  no session left can be taken over by decision 7, so it should run right after the
  deploy.
* (−) `test_at_27_reset_a_forgotten_password.test.ts` now confirms Bruno's address
  before the reset scenarios. The acceptance tests share `tests/acceptance/support`,
  and each uses its own schema, because test files run in parallel.
* (−) Changing the email address is out of scope: the profile shows it but cannot
  change it, so Better Auth's change-email confirmation is not configured.
* (−) Checked by hand (`docs/process/TESTING.md`): the screens, and the email in
  Mailpit at `localhost:8025`, including the expired and used-link messages.
