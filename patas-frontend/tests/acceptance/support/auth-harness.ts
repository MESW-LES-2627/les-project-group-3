/**
 * Shared by the frontend acceptance tests: a real PostgreSQL schema migrated with
 * Better Auth's own migrator, and requests sent to Better Auth's real HTTP handler.
 */
import { getMigrations } from "better-auth/db/migration";
import { Pool } from "pg";

import { createAuth, type CreateAuthOptions } from "@/lib/auth";

export const BASE_URL = "http://localhost:3000";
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

// Test files run in parallel: when both find no test database, one CREATE loses.
async function ensureTestDatabase(adminUrl: string): Promise<void> {
  const adminPool = new Pool({ connectionString: adminUrl });
  try {
    const exists = await adminPool.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [TEST_DATABASE],
    );
    if (exists.rowCount === 0) {
      await adminPool.query(`CREATE DATABASE ${TEST_DATABASE}`).catch((error) => {
        // 42P04 duplicate_database, 23505 when both inserts race in pg_database.
        if (!["42P04", "23505"].includes((error as { code?: string }).code ?? "")) {
          throw error;
        }
      });
    }
  } finally {
    await adminPool.end();
  }
}

/**
 * A fresh schema of its own for each test file, so files running in parallel never
 * drop each other's tables.
 */
export async function openAuthSchema(schema: string): Promise<Pool> {
  const { adminUrl, testUrl } = testDatabaseUrl();
  await ensureTestDatabase(adminUrl);

  const pool = new Pool({
    connectionString: testUrl,
    options: `-c search_path=${schema}`,
  });
  await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await pool.query(`CREATE SCHEMA ${schema}`);
  return pool;
}

export async function createMigratedAuth(options: CreateAuthOptions) {
  const auth = createAuth({ baseURL: BASE_URL, ...options });
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  return auth;
}

export async function truncateAuthTables(pool: Pool): Promise<void> {
  await pool.query(
    'TRUNCATE "user", "session", "account", "verification" CASCADE',
  );
}

export type Auth = Awaited<ReturnType<typeof createMigratedAuth>>;

export type JsonResponse = {
  readonly status: number;
  readonly headers: Headers;
  readonly json: Record<string, unknown>;
};

export type Redirect = {
  readonly status: number;
  readonly location: URL | null;
  // The session cookie the response set, "" when it set none.
  readonly cookie: string;
};

export function cookieOf(headers: Headers): string {
  return headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

export function firstUrl(text: string): string {
  const match = text.match(/https?:\/\/\S+/);
  if (!match) {
    throw new Error(`No URL found in email: ${text}`);
  }
  return match[0];
}

/** Speaks to Better Auth's handler the way the browser does. */
export class AuthClient {
  private readonly auth: Auth;

  constructor(auth: Auth) {
    this.auth = auth;
  }

  async postJson(
    path: string,
    body: Record<string, unknown>,
  ): Promise<JsonResponse> {
    const response = await this.auth.handler(
      new Request(`${BASE_URL}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE_URL },
        body: JSON.stringify(body),
      }),
    );
    return {
      status: response.status,
      headers: response.headers,
      json: (await response.json()) as Record<string, unknown>,
    };
  }

  // Opens a link from an email, without following the redirect.
  async open(url: string): Promise<Redirect> {
    const response = await this.auth.handler(new Request(url, { method: "GET" }));
    const location = response.headers.get("location");
    return {
      status: response.status,
      location: location ? new URL(location, BASE_URL) : null,
      cookie: cookieOf(response.headers),
    };
  }

  async session(cookie: string): Promise<unknown> {
    const response = await this.auth.handler(
      new Request(`${BASE_URL}/api/auth/get-session`, {
        method: "GET",
        headers: { cookie },
      }),
    );
    return response.json();
  }
}
