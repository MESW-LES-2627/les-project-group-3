/**
 * AT-27 (#133), covers US-27 (#119): reset a forgotten password.
 *
 * Drives Better Auth's real HTTP handler against a real PostgreSQL `patas_auth`
 * schema (migrated from scratch with Better Auth's own migrator) and captures
 * outbound emails through `InMemoryEmailSender`.
 */
import { getMigrations } from "better-auth/db/migration";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createAuth } from "@/lib/auth";
import { InMemoryEmailSender } from "@/lib/email-sender";

const BASE_URL = "http://localhost:3000";
const TEST_DATABASE = "patas_test";
const DEFAULT_DB_URL =
  "postgresql://patas_admin:securepassword@localhost:5433/patas_db";

function testDatabaseUrl(): { adminUrl: string; testUrl: string } {
  const admin = new URL(process.env.DATABASE_URL ?? DEFAULT_DB_URL);
  admin.searchParams.delete("schema");

  const test = new URL(admin.toString());
  test.pathname = `/${TEST_DATABASE}`;
  return { adminUrl: admin.toString(), testUrl: test.toString() };
}

async function ensureTestDatabase(adminUrl: string): Promise<void> {
  const adminPool = new Pool({ connectionString: adminUrl });
  try {
    const exists = await adminPool.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [TEST_DATABASE],
    );
    if (exists.rowCount === 0) {
      await adminPool.query(`CREATE DATABASE ${TEST_DATABASE}`);
    }
  } finally {
    await adminPool.end();
  }
}

describe("AT-27: Reset a forgotten password", () => {
  let pool: Pool;
  let emailSender: InMemoryEmailSender;
  let auth: ReturnType<typeof createAuth>;

  async function postJson(path: string, body: Record<string, unknown>) {
    const response = await auth.handler(
      new Request(`${BASE_URL}${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: BASE_URL,
        },
        body: JSON.stringify(body),
      }),
    );
    return {
      status: response.status,
      headers: response.headers,
      json: (await response.json()) as Record<string, unknown>,
    };
  }

  async function signUpBruno(password = "old-password-123") {
    const res = await postJson("/api/auth/sign-up/email", {
      name: "Bruno",
      email: "bruno@example.com",
      password,
    });
    expect(res.status).toBe(200);
    return res.headers
      .getSetCookie()
      .map((cookie) => cookie.split(";")[0])
      .join("; ");
  }

  function extractResetUrl(text: string): string {
    const match = text.match(/https?:\/\/\S+/);
    if (!match) {
      throw new Error(`No URL found in reset email: ${text}`);
    }
    return match[0];
  }

  async function openResetLink(url: string): Promise<URL> {
    const response = await auth.handler(new Request(url, { method: "GET" }));
    expect(response.status).toBe(302);
    const location = response.headers.get("location");
    if (!location) {
      throw new Error("Expected redirect Location header from reset link");
    }
    return new URL(location, BASE_URL);
  }

  beforeAll(async () => {
    const { adminUrl, testUrl } = testDatabaseUrl();
    await ensureTestDatabase(adminUrl);

    pool = new Pool({
      connectionString: testUrl,
      options: "-c search_path=patas_auth",
    });
    await pool.query("DROP SCHEMA IF EXISTS patas_auth CASCADE");
    await pool.query("CREATE SCHEMA patas_auth");

    emailSender = new InMemoryEmailSender();
    auth = createAuth({
      database: pool,
      baseURL: BASE_URL,
      secret: "test-secret-with-at-least-32-characters-for-at-27",
      emailSender,
    });

    const { runMigrations } = await getMigrations(auth.options);
    await runMigrations();
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE patas_auth."user", patas_auth."session", patas_auth."account", patas_auth."verification" CASCADE',
    );
    emailSender.clear();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("sends a reset link, lets Bruno set a new password, rejects the old one, and revokes prior sessions", async () => {
    // Given Bruno has an account and an active session
    const priorCookie = await signUpBruno("old-password-123");

    // When he asks for a reset with his email
    const requestRes = await postJson("/api/auth/request-password-reset", {
      email: "bruno@example.com",
      redirectTo: "/reset-password",
    });
    expect(requestRes.status).toBe(200);

    // Then he receives an email with a link
    expect(emailSender.sent).toHaveLength(1);
    expect(emailSender.sent[0]?.to).toBe("bruno@example.com");
    const resetLink = extractResetUrl(emailSender.sent[0]?.text ?? "");

    // When he opens the link and sets a new password
    const redirected = await openResetLink(resetLink);
    expect(redirected.pathname).toBe("/reset-password");
    const token = redirected.searchParams.get("token");
    expect(token).toBeTruthy();

    const resetRes = await postJson("/api/auth/reset-password", {
      newPassword: "new-password-456",
      token,
    });
    expect(resetRes.status).toBe(200);

    // Then he can log in with the new password and no longer with the old one
    const oldLogin = await postJson("/api/auth/sign-in/email", {
      email: "bruno@example.com",
      password: "old-password-123",
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await postJson("/api/auth/sign-in/email", {
      email: "bruno@example.com",
      password: "new-password-456",
    });
    expect(newLogin.status).toBe(200);

    // And his earlier session was revoked
    const oldSession = await auth.handler(
      new Request(`${BASE_URL}/api/auth/get-session`, {
        method: "GET",
        headers: { cookie: priorCookie },
      }),
    );
    expect(await oldSession.json()).toBeNull();
  });

  it("refuses a reset link that was already used", async () => {
    await signUpBruno("old-password-123");
    await postJson("/api/auth/request-password-reset", {
      email: "bruno@example.com",
      redirectTo: "/reset-password",
    });

    const resetLink = extractResetUrl(emailSender.sent[0]?.text ?? "");
    const redirected = await openResetLink(resetLink);
    const token = redirected.searchParams.get("token");
    expect(token).toBeTruthy();

    // First use succeeds
    const firstReset = await postJson("/api/auth/reset-password", {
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
    const secondReset = await postJson("/api/auth/reset-password", {
      newPassword: "another-password-789",
      token,
    });
    expect(secondReset.status).toBe(400);
    expect(["INVALID_TOKEN", "EXPIRED_TOKEN"]).toContain(secondReset.json.code);
  });

  it("refuses a reset link that has expired", async () => {
    await signUpBruno("old-password-123");
    await postJson("/api/auth/request-password-reset", {
      email: "bruno@example.com",
      redirectTo: "/reset-password",
    });

    const resetLink = extractResetUrl(emailSender.sent[0]?.text ?? "");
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
    const expiredReset = await postJson("/api/auth/reset-password", {
      newPassword: "should-not-apply-999",
      token: urlPathToken,
    });
    expect(expiredReset.status).toBe(400);
    expect(["INVALID_TOKEN", "EXPIRED_TOKEN"]).toContain(
      expiredReset.json.code,
    );

    // Original password remains unchanged
    const login = await postJson("/api/auth/sign-in/email", {
      email: "bruno@example.com",
      password: "old-password-123",
    });
    expect(login.status).toBe(200);
  });

  it("returns the same response for an unregistered email without sending an email", async () => {
    await signUpBruno("old-password-123");

    const known = await postJson("/api/auth/request-password-reset", {
      email: "bruno@example.com",
      redirectTo: "/reset-password",
    });
    const unknown = await postJson("/api/auth/request-password-reset", {
      email: "nobody@example.com",
      redirectTo: "/reset-password",
    });

    expect(unknown.status).toBe(known.status);
    expect(unknown.json).toEqual(known.json);
    expect(emailSender.sent).toHaveLength(1);
    expect(emailSender.sent[0]?.to).toBe("bruno@example.com");
  });
});
