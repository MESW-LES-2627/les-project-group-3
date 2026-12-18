/**
 * AT-27 (#133), covers US-27 (#119): reset a forgotten password.
 *
 * Drives Better Auth's real HTTP handler against a real PostgreSQL `patas_auth`
 * schema (migrated from scratch with Better Auth's own migrator) and captures
 * outbound emails through `InMemoryEmailSender`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { InMemoryEmailSender } from "@/lib/email-sender";

import {
  AuthClient,
  createMigratedAuth,
  firstUrl,
  openAuthSchema,
  truncateAuthTables,
} from "./support/auth-harness";

describe("AT-27: Reset a forgotten password", () => {
  let pool: Pool;
  let emailSender: InMemoryEmailSender;
  let client: AuthClient;

  // Bruno signs up and confirms his address (US-45): the confirmation link signs him
  // in, and that session is the one a reset must revoke.
  async function signUpBruno(password = "old-password-123") {
    const res = await client.postJson("/api/auth/sign-up/email", {
      name: "Bruno",
      email: "bruno@example.com",
      password,
    });
    expect(res.status).toBe(200);
    const confirmed = await client.open(firstUrl(emailSender.sent[0]?.text ?? ""));
    expect(confirmed.cookie).toContain("session_token");
    emailSender.clear();
    return confirmed.cookie;
  }

  async function openResetLink(url: string): Promise<URL> {
    const response = await client.open(url);
    expect(response.status).toBe(302);
    if (!response.location) {
      throw new Error("Expected redirect Location header from reset link");
    }
    return response.location;
  }

  beforeAll(async () => {
    pool = await openAuthSchema("patas_auth");
    emailSender = new InMemoryEmailSender();
    const auth = await createMigratedAuth({
      database: pool,
      secret: "test-secret-with-at-least-32-characters-for-at-27",
      emailSender,
    });
    client = new AuthClient(auth);
  });

  beforeEach(async () => {
    await truncateAuthTables(pool);
    emailSender.clear();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("sends a reset link, lets Bruno set a new password, rejects the old one, and revokes prior sessions", async () => {
    // Given Bruno has an account and an active session
    const priorCookie = await signUpBruno("old-password-123");
    expect(await client.session(priorCookie)).not.toBeNull();

    // When he asks for a reset with his email
    const requestRes = await client.postJson("/api/auth/request-password-reset", {
      email: "bruno@example.com",
      redirectTo: "/reset-password",
    });
    expect(requestRes.status).toBe(200);

    // Then he receives an email with a link
    expect(emailSender.sent).toHaveLength(1);
    expect(emailSender.sent[0]?.to).toBe("bruno@example.com");
    const resetLink = firstUrl(emailSender.sent[0]?.text ?? "");

    // When he opens the link and sets a new password
    const redirected = await openResetLink(resetLink);
    expect(redirected.pathname).toBe("/reset-password");
    const token = redirected.searchParams.get("token");
    expect(token).toBeTruthy();

    const resetRes = await client.postJson("/api/auth/reset-password", {
      newPassword: "new-password-456",
      token,
    });
    expect(resetRes.status).toBe(200);

    // Then he can log in with the new password and no longer with the old one
    const oldLogin = await client.postJson("/api/auth/sign-in/email", {
      email: "bruno@example.com",
      password: "old-password-123",
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await client.postJson("/api/auth/sign-in/email", {
      email: "bruno@example.com",
      password: "new-password-456",
    });
    expect(newLogin.status).toBe(200);

    // And his earlier session was revoked
    expect(await client.session(priorCookie)).toBeNull();
  });

  it("refuses a reset link that was already used", async () => {
    await signUpBruno("old-password-123");
    await client.postJson("/api/auth/request-password-reset", {
      email: "bruno@example.com",
      redirectTo: "/reset-password",
    });

    const resetLink = firstUrl(emailSender.sent[0]?.text ?? "");
    const redirected = await openResetLink(resetLink);
    const token = redirected.searchParams.get("token");
    expect(token).toBeTruthy();

    // First use succeeds
    const firstReset = await client.postJson("/api/auth/reset-password", {
      newPassword: "new-password-456",
      token,
    });
    expect(firstReset.status).toBe(200);

    // Reopening the same link redirects with INVALID_TOKEN
    const reopened = await openResetLink(resetLink);
    expect(reopened.pathname).toBe("/reset-password");
    expect(reopened.searchParams.get("error")).toBe("INVALID_TOKEN");
    expect(reopened.searchParams.get("token")).toBeNull();

    // Reusing the token directly is refused
    const secondReset = await client.postJson("/api/auth/reset-password", {
      newPassword: "another-password-789",
      token,
    });
    expect(secondReset.status).toBe(400);
    expect(["INVALID_TOKEN", "EXPIRED_TOKEN"]).toContain(secondReset.json.code);
  });

  it("refuses a reset link that has expired", async () => {
    await signUpBruno("old-password-123");
    await client.postJson("/api/auth/request-password-reset", {
      email: "bruno@example.com",
      redirectTo: "/reset-password",
    });

    const resetLink = firstUrl(emailSender.sent[0]?.text ?? "");
    const urlPathToken = new URL(resetLink).pathname.split("/").pop();
    expect(urlPathToken).toBeTruthy();

    // Expire the stored verification token in PostgreSQL
    await pool.query(
      'UPDATE patas_auth."verification" SET "expiresAt" = NOW() - INTERVAL \'1 minute\'',
    );

    // Opening the expired link redirects with INVALID_TOKEN
    const reopened = await openResetLink(resetLink);
    expect(reopened.pathname).toBe("/reset-password");
    expect(reopened.searchParams.get("error")).toBe("INVALID_TOKEN");
    expect(reopened.searchParams.get("token")).toBeNull();

    // Submitting the expired token directly is refused
    const expiredReset = await client.postJson("/api/auth/reset-password", {
      newPassword: "should-not-apply-999",
      token: urlPathToken,
    });
    expect(expiredReset.status).toBe(400);
    expect(["INVALID_TOKEN", "EXPIRED_TOKEN"]).toContain(
      expiredReset.json.code,
    );

    // Original password remains unchanged
    const login = await client.postJson("/api/auth/sign-in/email", {
      email: "bruno@example.com",
      password: "old-password-123",
    });
    expect(login.status).toBe(200);
  });

  it("returns the same response for an unregistered email without sending an email", async () => {
    await signUpBruno("old-password-123");

    const known = await client.postJson("/api/auth/request-password-reset", {
      email: "bruno@example.com",
      redirectTo: "/reset-password",
    });
    const unknown = await client.postJson("/api/auth/request-password-reset", {
      email: "nobody@example.com",
      redirectTo: "/reset-password",
    });

    expect(unknown.status).toBe(known.status);
    expect(unknown.json).toEqual(known.json);
    expect(emailSender.sent).toHaveLength(1);
    expect(emailSender.sent[0]?.to).toBe("bruno@example.com");
  });
});
