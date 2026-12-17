# Action Required: Staging Infrastructure Setup (Issue #84)

## 1. Database (Neon)
We need a separate database so staging tests and migrations don't corrupt production data.
1. Go to [Neon](https://neon.tech/) account and create a new project called `patas-staging`.
2. Create a database role/user (e.g., `patas_admin`) and a database (e.g., `patas_db`).
3. Copy the new Postgres connection string. 

## 2. Storage (Cloudflare R2)
We need an isolated storage bucket so staging image uploads do not mix with production media.
1. Go to the Cloudflare Dashboard and navigate to **R2 Object Storage**.
2. Click **Create bucket** and name it something like `patas-media-staging`.
3. Click **Manage R2 API Tokens** and create a new API token.
4. Grant it **Object Read & Write** permissions specifically for the new staging bucket.
5. Copy the generated **Access Key ID**, **Secret Access Key**, and the bucket's **S3 Endpoint URL**.

## 3. Backend (Render)
We need a second API instance running the code from the `staging` branch.
1. Go to [Render](https://render.com/) account and create a new **Web Service**.
2. Connect it to our repository: `MESW-LES-2627/les-project-group-3`. 
*(Note: You may need to authorize Render to access this repo if you haven't already).*
3. **Crucial:** Set the **Branch** to `staging` (not `main`).
4. Add the environment variables:
  * `DATABASE_URL`: (The new Neon staging connection string from Step 1)
  * `JWT_SECRET`: (Generate a new random string, do not reuse the production secret)
  * `ALLOWED_ORIGINS`: (The Vercel URL we will create in step 4)
  * `AWS_ACCESS_KEY_ID`: (Your R2 Access Key ID from Step 2)
  * `AWS_SECRET_ACCESS_KEY`: (Your R2 Secret Access Key from Step 2)
  * `AWS_S3_ENDPOINT_URL`: (Your R2 S3 Endpoint URL from Step 2)
  * `AWS_STORAGE_BUCKET_NAME`: (The name of your new R2 bucket, e.g., `patas-media-staging`)
  * `ABLY_API_KEY`: (The API key of the Ably app `patas-staging`; one Ably app per environment, see ADR 0029)
  * `SITE_URL`: (The Vercel URL from step 4, without a trailing slash; the links in the emails about requests go there, see ADR 0043)
5. Copy the new Render service URL (e.g., `https://patas-backend-staging.onrender.com`).

## 4. Frontend (Vercel)
1. Log into [Vercel](https://vercel.com/) account and click **Add New → Project**.
2. Import our deployment mirror repository: `ammp102/les-project-group-3-deploy`.
3. **Crucial:** Before clicking Deploy, open the **Framework Preset / Build and Output Settings**. Look for the **Root Directory** or **Git** settings and change the **Production Branch** to `staging`. (This makes Vercel build the staging branch as the main URL).
4. Open the **Environment Variables** section and add:
  * `NEXT_PUBLIC_API_URL`: (Your new Render staging URL)
  * `BACKEND_URL`: (Your new Render staging URL)
  * `ABLY_API_KEY`: (The same key as Render. Server only: never prefix it with `NEXT_PUBLIC_`)
5. Click **Deploy**. Vercel will give you a permanent URL for this staging app.

## 5. Email Delivery (SMTP Provider — e.g., Brevo)
Staging sends real emails through an SMTP relay configured via environment variables on the Render backend service. Render blocks port `25`, so always use port `587` (STARTTLS) or `465` (TLS).

1. Create a free account on [Brevo](https://www.brevo.com/) (or any SMTP relay).
2. Verify a sender email address under **Senders, Domains & Dedicated IPs → Senders**.
3. Open **SMTP & API → SMTP** and generate an SMTP key.
4. Add these environment variables to the Render staging backend service (Step 3):
  * `SMTP_HOST`: `smtp-relay.brevo.com`
  * `SMTP_PORT`: `587`
  * `SMTP_USERNAME`: (your Brevo SMTP login)
  * `SMTP_PASSWORD`: (your generated Brevo SMTP key)
  * `SMTP_FROM`: `Patas <your-verified-sender@example.com>`
  * `SMTP_START_TLS`: `true`
  * `SMTP_USE_TLS`: `false`
5. Verify delivery from the Render Shell (or locally with those env vars):
   `uv run python scripts/send_test_email.py your-address@example.com`

### Shared Secret for Auth Emails (US-27)
Generate a strong random string and set `INTERNAL_EMAIL_SECRET` to the **same value** on both:
* Render staging backend service (Step 3)
* Vercel staging frontend project (Step 4)

## 6. Confirm Existing Accounts (US-45)
Since US-45 an account must confirm its email address before it can log in ([ADR 0051](architecture/adr/0051-confirm-email-at-sign-up.md)). Accounts created before that change are not confirmed, so run this **once per database, right after the deploy** that brings US-45 (staging first, then production when it reaches `main`). Alembic does not touch `patas_auth`, so this is not a migration.

1. Note when the deploy that brings US-45 went live, in UTC (for example from the Vercel deployment). Only accounts created before it are confirmed: an account created after it has not proved it owns its address, so the statement can be run again at any time without confirming one.
2. Open the Neon SQL Editor of that environment's project, or use `psql` with its connection string (the one from the Neon dashboard, without `+asyncpg`).
3. Run, with that time in place of `2026-12-14 18:00:00+00`:
   ```sql
   UPDATE patas_auth."user" SET "emailVerified" = true
   WHERE "emailVerified" = false AND "createdAt" < '2026-12-14 18:00:00+00';
   ```
4. Locally (Docker Compose), open `docker compose exec db psql -U patas_admin -d patas_db` and run the same statement, with the time you started the US-45 version.

Until it runs, an older account is asked to confirm its address at its next login, and a new link is emailed to it. Run it soon after the deploy all the same: until then, an older account that has no session left (its owner logged out) can be taken over by a new sign-up with its address (ADR 0051, decision 7). The confirmation emails use the same SMTP settings and `INTERNAL_EMAIL_SECRET` as the password reset (Step 5); nothing new is needed.
