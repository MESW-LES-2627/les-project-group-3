/**
 * AT-32 (#138), covers US-36 (#128): a suspended user cannot log in or use an
 * existing session.
 *
 * Drives Better Auth's real HTTP handler against a real PostgreSQL database with
 * both `patas_auth` and `patas.users`, exercising the production SQL suspension
 * check (`createDomainUserSuspensionChecker`).
 */
import { getMigrations } from "better-auth/db/migration";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createAuth, createDomainUserSuspensionChecker } from "@/lib/auth";
import { InMemoryEmailSender } from "@/lib/email-sender";

import { cookieOf, firstUrl } from "./support/auth-harness";

const BASE_URL = "http://localhost:3000";
const TEST_DATABASE = "patas_test_at_32";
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

const TEST_SCHEMA = "patas_auth_at_32";

describe("AT-32: A suspended user cannot log in or keep using an existing session", () => {
  let pool: Pool;
  let auth: ReturnType<typeof createAuth>;
  const emailSender = new InMemoryEmailSender();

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

  async function getSession(cookie: string) {
    const response = await auth.handler(
      new Request(`${BASE_URL}/api/auth/get-session`, {
        method: "GET",
        headers: { cookie, origin: BASE_URL },
      }),
    );
    return {
      status: response.status,
      json: (await response.json()) as Record<string, unknown> | null,
    };
  }

  beforeAll(async () => {
    const { adminUrl, testUrl } = testDatabaseUrl();
    await ensureTestDatabase(adminUrl);

    pool = new Pool({
      connectionString: testUrl,
      options: `-c search_path=${TEST_SCHEMA}`,
    });
    await pool.query(`DROP SCHEMA IF EXISTS ${TEST_SCHEMA} CASCADE`);
    await pool.query(`CREATE SCHEMA ${TEST_SCHEMA}`);
    await pool.query("CREATE SCHEMA IF NOT EXISTS patas");
    await pool.query(
      `CREATE TABLE IF NOT EXISTS patas.users (
        id UUID PRIMARY KEY,
        is_suspended BOOLEAN NOT NULL DEFAULT FALSE
      )`,
    );

    auth = createAuth({
      database: pool,
      baseURL: BASE_URL,
      secret: "test-secret-at-least-32-characters-long",
      emailSender,
      isUserSuspended: createDomainUserSuspensionChecker(pool),
    });

    const { runMigrations } = await getMigrations(auth.options);
    await runMigrations();
  }, 30_000);

  beforeEach(async () => {
    await pool.query(
      `TRUNCATE ${TEST_SCHEMA}."session", ${TEST_SCHEMA}."account", ${TEST_SCHEMA}."verification", ${TEST_SCHEMA}."user", patas.users CASCADE`,
    );
  });

  afterAll(async () => {
    if (pool) {
      await pool.query(`DROP SCHEMA IF EXISTS ${TEST_SCHEMA} CASCADE`);
      await pool.end();
    }
  });

  it("rejects existing sessions and blocks new logins once patas.users.is_suspended is true", async () => {
    const signUp = await postJson("/api/auth/sign-up/email", {
      name: "Bruno",
      email: "bruno@example.com",
      password: "bruno-password-123",
    });
    expect(signUp.status).toBe(200);
    const brunoId = (signUp.json.user as { id: string }).id;
    // US-45: the confirmation link, not the sign-up, gives Bruno his session.
    const confirmed = await auth.handler(
      new Request(firstUrl(emailSender.sent.at(-1)?.text ?? ""), { method: "GET" }),
    );
    const cookie = cookieOf(confirmed.headers);
    expect(cookie).toContain("session_token");

    await pool.query(
      "INSERT INTO patas.users (id, is_suspended) VALUES ($1, FALSE)",
      [brunoId],
    );

    // Before suspension, Bruno's existing session is valid and he can log in.
    const sessionBefore = await getSession(cookie);
    expect(sessionBefore.status).toBe(200);
    expect(sessionBefore.json).not.toBeNull();

    const loginBefore = await postJson("/api/auth/sign-in/email", {
      email: "bruno@example.com",
      password: "bruno-password-123",
    });
    expect(loginBefore.status).toBe(200);

    // Once suspended in patas.users, both his existing session and new logins are rejected.
    await pool.query(
      "UPDATE patas.users SET is_suspended = TRUE WHERE id = $1",
      [brunoId],
    );

    const sessionAfter = await getSession(cookie);
    expect(sessionAfter.status).toBe(200);
    expect(sessionAfter.json).toBeNull();

    const loginAfter = await postJson("/api/auth/sign-in/email", {
      email: "bruno@example.com",
      password: "bruno-password-123",
    });
    expect(loginAfter.status).toBe(403);
    expect(String(loginAfter.json.message ?? "")).toMatch(/suspended/i);
  });
});
