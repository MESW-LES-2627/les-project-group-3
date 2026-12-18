// End-to-end check of the auth handoff: Better-Auth (Next.js) -> JWT -> FastAPI.
// Needs Postgres, FastAPI and `next dev` running, and BETTER_AUTH_SECRET when the app
// does not use Docker Compose's default. Usage: npm run smoke:auth
import assert from "node:assert/strict";

import { confirmAndSignIn, cookieOf } from "./confirmed-session.mjs";

const NEXT = process.env.NEXT_URL ?? "http://localhost:3000";
const API = process.env.FASTAPI_URL ?? "http://localhost:8000";
const email = `smoke+${Date.now()}@example.com`;

// 1. Register through the Next.js API. No session until the address is confirmed
// (US-45), so sign-in is refused.
const signUp = await fetch(`${NEXT}/api/auth/sign-up/email`, {
  method: "POST",
  headers: { "content-type": "application/json", origin: NEXT },
  body: JSON.stringify({
    name: "Smoke Test",
    email,
    password: "correct-horse-battery",
  }),
});
const signUpBody = await signUp.text();
assert.equal(signUp.status, 200, `sign-up failed: ${signUpBody}`);
assert.ok(!cookieOf(signUp).includes("session_token"), "sign-up must not sign in");
const early = await fetch(`${NEXT}/api/auth/sign-in/email`, {
  method: "POST",
  headers: { "content-type": "application/json", origin: NEXT },
  body: JSON.stringify({ email, password: "correct-horse-battery" }),
});
assert.equal(early.status, 403, "an unconfirmed account must not sign in");

// Confirming the address, as the emailed link does, signs the account in.
const cookie = await confirmAndSignIn(NEXT, email);

// 2. Exchange the session for a JWT.
const tokenResponse = await fetch(`${NEXT}/api/auth/token`, {
  headers: { cookie },
});
assert.equal(tokenResponse.status, 200, "token request failed");
const { token } = await tokenResponse.json();
assert.ok(token, "no token returned");

const me = (bearer) =>
  fetch(`${API}/me`, {
    headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
  });

// 3. FastAPI refuses a request without a token.
assert.equal((await me()).status, 401, "request without token must be 401");

// 4. A valid token is accepted and the user is provisioned.
const first = await me(token);
const firstBody = await first.text();
assert.equal(first.status, 200, `valid token rejected: ${firstBody}`);
const user = JSON.parse(firstBody);
assert.equal(user.email, email);
assert.equal(user.name, "Smoke Test");
assert.equal(user.is_platform_admin, false);

// 5. A second call returns the same user (no duplicate).
const second = await (await me(token)).json();
assert.equal(second.id, user.id, "second call must return the same user");

// 6. A tampered token is refused.
const tampered = token.slice(0, -1) + (token.endsWith("A") ? "B" : "A");
assert.equal((await me(tampered)).status, 401, "tampered token must be 401");

// 7. The token publishes an animal, which the public catalog lists (AC1, AC5).
const published = await fetch(`${API}/animals`, {
  method: "POST",
  headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  body: JSON.stringify({ name: "Smoke Rex", species: "dog", age_in_months: 3 }),
});
assert.equal(published.status, 201, `publish failed: ${await published.clone().text()}`);
const animal = await published.json();
assert.equal(animal.owner_id, user.id, "publisher must be the owner");
const catalog = await (await fetch(`${API}/animals`)).json();
assert.ok(
  catalog.some((a) => a.id === animal.id),
  "published animal must be in the public catalog",
);

console.log(
  `OK: ${email} registered, authenticated, provisioned as ${user.id} and published ${animal.id}`,
);
