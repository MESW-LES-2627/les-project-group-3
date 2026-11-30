# ADR 0030: Granting platform admin rights

| | |
| :-- | :-- |
| **Status** | Proposed |
| **Date** | 2026-11-30 |
| **Scope** | Creating platform admins, locally and in production |
| **Related** | [0001-authentication](0001-authentication.md), [0022-staging-deployment](0022-staging-deployment.md) |

## Context

ADR 0001 keeps authority out of the token: `is_platform_admin` lives only in
`patas.users` and every new user starts as a regular user. Nothing could set it,
so the only way to get an admin was editing the database by hand. We need a way
that works locally and on the deployed environments (Render, Vercel, Neon), without
giving the public any new way to become admin.

## Decisions

1. **An operator command grants and revokes admin:**
   `patas-backend/scripts/make_admin.py [--revoke] <email>`. It goes through the
   domain (`UserService.grant_platform_admin` / `revoke_platform_admin` →
   `User.grant_platform_admin` / `revoke_platform_admin` → `UserRepository.update`),
   finds the user by email ignoring case, and is safe to run again.
2. **It targets whichever database `DATABASE_URL` points at.** Locally it runs in the
   backend container; for staging or production a team member runs it from their
   machine with that environment's Neon URL. Being able to grant admin therefore
   requires the database credentials, which already give full control.
3. **The command never creates accounts.** People register through the app, which
   keeps Better-Auth as the only owner of credentials (ADR 0001) and means nobody
   chooses another person's password. The user must have used the app once after
   signing up, because that first authenticated call creates their `patas.users` row.
4. **The API still cannot grant admin.** No endpoint, sign-up field or token claim
   sets `is_platform_admin`.
5. **Demo admin:** `pnpm seed:demo` registers `admin.demo@example.com` and calls
   `GET /me` so its row exists; `make_admin.py` is then run for it like for anyone.

## Alternatives rejected

* **Flag in the sign-up request or the token:** sign-up is public, so anyone could
  register as admin. Contradicts ADR 0001.
* **Admin email list in an environment variable:** sign-up does not verify email
  addresses, so whoever registers a listed address first becomes admin. Possible
  once email verification exists.
* **Seed script writing to the database:** bypasses the domain and needs the
  database to be reachable from the machine running it, which is only true locally.
* **A protected HTTP endpoint for bootstrapping:** a public way to become admin,
  guarded only by a secret or a flag that must never leak or be left on.

## Consequences

* (+) No new public surface; only people with database access can create admins.
* (+) The same command works in every environment.
* (-) Granting admin is a manual step, also after seeding a fresh local database.
* (+) Revoking takes effect on the user's next request: `is_platform_admin` is read
  from `patas.users` on every request, never cached in the token.
* (-) The operator's checkout must match the code deployed to the target
  environment, so the command's SQL matches its schema.
* (-) Promoting users day to day still needs an in-app action restricted to admins;
  this command remains the way to create the first one.
