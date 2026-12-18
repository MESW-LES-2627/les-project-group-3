/**
 * US-45 (#174): confirm my email address when I sign up.
 *
 * Drives Better Auth's real HTTP handler against a real PostgreSQL schema (migrated
 * from scratch with Better Auth's own migrator) and captures outbound emails through
 * `InMemoryEmailSender`. The links are signed tokens with no row in the database, so
 * expiry is reached by moving the clock, not by editing a row. The username chosen
 * at sign-up is claimed through `ChosenUsernames`, as the confirmation page and the
 * log-in do, with the backend call replaced by a recording function.
 */
import type { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { ChosenUsernames, type SaveUsername } from "@/lib/chosen-username";
import { InMemoryEmailSender } from "@/lib/email-sender";
import { CONFIRM_EMAIL_PATH, confirmEmailCallback } from "@/lib/email-verification";

import {
  type Auth,
  AuthClient,
  cookieOf,
  createMigratedAuth,
  firstUrl,
  openAuthSchema,
  truncateAuthTables,
} from "./support/auth-harness";

const HOUR_MS = 60 * 60 * 1000;
const EMAIL = "bruno@example.com";
const PASSWORD = "bruno-password-123";
const USERNAME = "bruno_s";

type SessionUser = { email: string; name: string; emailVerified: boolean };

describe("US-45: Confirm my email address when I sign up", () => {
  let pool: Pool;
  let auth: Auth;
  let emailSender: InMemoryEmailSender;
  let client: AuthClient;
  let usernames: ChosenUsernames;

  // What the register page sends: the chosen username rides in the callback.
  function signUp(name: string, password: string, username: string) {
    return client.postJson("/api/auth/sign-up/email", {
      name,
      email: EMAIL,
      password,
      callbackURL: confirmEmailCallback(username),
    });
  }

  function signUpBruno() {
    return signUp("Bruno", PASSWORD, USERNAME);
  }

  function signIn(password: string) {
    return client.postJson("/api/auth/sign-in/email", { email: EMAIL, password });
  }

  function signInBruno() {
    return signIn(PASSWORD);
  }

  async function userOf(cookie: string): Promise<SessionUser | undefined> {
    const session = (await client.session(cookie)) as { user: SessionUser } | null;
    return session?.user;
  }

  // What the confirmation page and the log-in do once someone is signed in.
  async function claimAs(cookie: string) {
    const user = await userOf(cookie);
    if (!user) {
      throw new Error("Expected a session");
    }
    const save = vi.fn<SaveUsername>(async () => ({ ok: true }));
    return { result: await usernames.claimFor(user, save), save };
  }

  async function userIds(): Promise<string[]> {
    const result = await pool.query<{ id: string }>(
      'SELECT id FROM "user" WHERE email = $1',
      [EMAIL],
    );
    return result.rows.map((row) => row.id);
  }

  function lastLink(): string {
    return firstUrl(emailSender.sent.at(-1)?.text ?? "");
  }

  function moveClockForward(ms: number) {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(Date.now() + ms));
  }

  async function isConfirmed(): Promise<boolean> {
    const result = await pool.query<{ emailVerified: boolean }>(
      'SELECT "emailVerified" FROM "user" WHERE email = $1',
      [EMAIL],
    );
    return result.rows[0]?.emailVerified === true;
  }

  beforeAll(async () => {
    pool = await openAuthSchema("patas_auth_us45");
    emailSender = new InMemoryEmailSender();
    auth = await createMigratedAuth({
      database: pool,
      secret: "test-secret-with-at-least-32-characters-for-us-45",
      emailSender,
    });
    client = new AuthClient(auth);
    usernames = new ChosenUsernames((await auth.$context).internalAdapter);
  });

  beforeEach(async () => {
    await truncateAuthTables(pool);
    emailSender.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await pool.end();
  });

  it("emails a link at sign-up, and opening it confirms the address and signs Bruno in", async () => {
    // When Bruno signs up, he gets no session yet
    const signUp = await signUpBruno();
    expect(signUp.status).toBe(200);
    expect(signUp.json.token).toBeNull();
    expect(signUp.headers.getSetCookie().join()).not.toContain("session_token");

    // And he receives an email with a link to confirm his address
    expect(emailSender.sent).toHaveLength(1);
    expect(emailSender.sent[0]?.to).toBe(EMAIL);
    expect(emailSender.sent[0]?.subject).toBe("Confirm your email address for Patas");
    expect(emailSender.sent[0]?.text).toContain("valid for 24 hours");

    // And he cannot use the platform before confirming
    const early = await signInBruno();
    expect(early.status).toBe(403);
    expect(early.json.code).toBe("EMAIL_NOT_VERIFIED");

    // When he opens the link
    const opened = await client.open(firstUrl(emailSender.sent[0]?.text ?? ""));

    // Then he lands on the confirmation page, signed in
    expect(opened.status).toBe(302);
    expect(opened.location?.pathname).toBe("/confirm-email");
    expect(opened.location?.searchParams.get("error")).toBeNull();
    const user = await userOf(opened.cookie);
    expect(user?.email).toBe(EMAIL);
    expect(user?.emailVerified).toBe(true);

    // And the username he chose at sign-up is claimed for him, once
    expect(await usernames.waitingFor(EMAIL)).toBe(USERNAME);
    const first = await claimAs(opened.cookie);
    expect(first.result).toEqual({ status: "claimed", username: USERNAME });
    expect(first.save).toHaveBeenCalledWith(USERNAME);

    // And his address is confirmed, so he can log in from now on
    expect(await isConfirmed()).toBe(true);
    const later = await signInBruno();
    expect(later.status).toBe(200);

    // And a later log-in renames nobody
    const again = await claimAs(cookieOf(later.headers));
    expect(again.result).toEqual({ status: "skipped" });
    expect(again.save).not.toHaveBeenCalled();
  });

  it("sends a new link when Bruno lost the first one and tries to log in", async () => {
    await signUpBruno();
    emailSender.clear(); // the first email is lost

    const blocked = await signInBruno();
    expect(blocked.status).toBe(403);
    expect(blocked.json.code).toBe("EMAIL_NOT_VERIFIED");

    // A new link is sent, and it also leads to the confirmation page
    expect(emailSender.sent).toHaveLength(1);
    const opened = await client.open(lastLink());
    expect(opened.location?.pathname).toBe("/confirm-email");
    expect(opened.location?.searchParams.get("error")).toBeNull();
    expect(opened.cookie).toContain("session_token");
    expect(await isConfirmed()).toBe(true);

    // And he still gets the username he chose at sign-up
    expect((await claimAs(opened.cookie)).result).toEqual({
      status: "claimed",
      username: USERNAME,
    });
  });

  it("keeps a link valid until 24 hours after it was sent", async () => {
    await signUpBruno();
    const link = lastLink();

    moveClockForward(24 * HOUR_MS - 60_000);
    const opened = await client.open(link);

    expect(opened.location?.searchParams.get("error")).toBeNull();
    expect(await isConfirmed()).toBe(true);
  });

  it("refuses an expired link with a clear error, and a new link asked for then works", async () => {
    await signUpBruno();
    const expiredLink = lastLink();

    // When Bruno opens the link more than 24 hours later
    moveClockForward(24 * HOUR_MS + 60_000);
    const expired = await client.open(expiredLink);

    // Then it is refused as expired, and he is neither confirmed nor signed in
    expect(expired.status).toBe(302);
    expect(expired.location?.pathname).toBe("/confirm-email");
    expect(expired.location?.searchParams.get("error")).toBe("TOKEN_EXPIRED");
    expect(expired.cookie).toBe("");
    expect(await isConfirmed()).toBe(false);

    // When he asks for a new link from that page
    const resend = await client.postJson("/api/auth/send-verification-email", {
      email: EMAIL,
      callbackURL: CONFIRM_EMAIL_PATH,
    });
    expect(resend.status).toBe(200);
    expect(resend.json).toEqual({ status: true });

    // Then a new email arrives and its link confirms his address
    expect(emailSender.sent).toHaveLength(2);
    const opened = await client.open(lastLink());
    expect(opened.location?.searchParams.get("error")).toBeNull();
    expect(opened.cookie).toContain("session_token");
    expect(await isConfirmed()).toBe(true);
    expect((await claimAs(opened.cookie)).result).toEqual({
      status: "claimed",
      username: USERNAME,
    });
  });

  it("refuses a link that was already used, with a clear error and no session", async () => {
    await signUpBruno();
    const link = lastLink();
    expect((await client.open(link)).location?.searchParams.get("error")).toBeNull();

    const reopened = await client.open(link);

    expect(reopened.status).toBe(302);
    expect(reopened.location?.pathname).toBe("/confirm-email");
    expect(reopened.location?.searchParams.get("error")).toBe("ALREADY_USED");
    expect(reopened.cookie).toBe("");
  });

  it("refuses a link whose token was tampered with", async () => {
    await signUpBruno();
    const link = new URL(lastLink());
    const token = link.searchParams.get("token") ?? "";
    link.searchParams.set("token", `${token.slice(0, -2)}xx`);

    const opened = await client.open(link.toString());

    expect(opened.location?.searchParams.get("error")).toBe("INVALID_TOKEN");
    expect(opened.cookie).toBe("");
    expect(await isConfirmed()).toBe(false);
  });

  it("answers a sign-up with a confirmed address like a new one, and changes nothing", async () => {
    const first = await signUpBruno();
    await client.open(lastLink());
    emailSender.clear();

    const again = await signUp("Mallory", "mallory-password-1", "mallory");

    expect(again.status).toBe(first.status);
    expect(again.json.token).toBeNull();
    expect(Object.keys(again.json).sort()).toEqual(Object.keys(first.json).sort());
    expect(Object.keys(again.json.user as object).sort()).toEqual(
      Object.keys(first.json.user as object).sort(),
    );
    expect(emailSender.sent).toHaveLength(0);
    // Bruno's account, password and chosen username are untouched
    expect((await signInBruno()).status).toBe(200);
    expect((await signIn("mallory-password-1")).status).toBe(401);
    expect(await usernames.waitingFor(EMAIL)).toBe(USERNAME);
  });

  it("gives an address nobody has confirmed to the person who signs up with it again", async () => {
    // Given Mallory signed up first with Bruno's address and a password she knows
    await signUp("Mallory", "mallory-password-1", "mallory");
    const mallorys = await userIds();
    emailSender.clear();

    // When Bruno signs up with his own address
    const signedUp = await signUpBruno();

    // Then he gets the same answer as any new sign-up, and a link of his own
    expect(signedUp.status).toBe(200);
    expect(signedUp.json.token).toBeNull();
    expect(emailSender.sent).toHaveLength(1);
    expect(await userIds()).not.toEqual(mallorys);

    // And opening it signs him in to his account, with his name and username
    const opened = await client.open(lastLink());
    expect((await userOf(opened.cookie))?.name).toBe("Bruno");
    expect((await claimAs(opened.cookie)).result).toEqual({
      status: "claimed",
      username: USERNAME,
    });

    // And Mallory's password no longer opens it, while his does
    expect((await signIn("mallory-password-1")).status).toBe(401);
    expect((await signInBruno()).status).toBe(200);
  });

  it("leaves an unconfirmed account that was signed in to before US-45 to its owner", async () => {
    // Given Bruno's account from before US-45: unconfirmed, but used
    await signUpBruno();
    const [brunosId] = await userIds();
    const context = await auth.$context;
    await context.internalAdapter.createSession(brunosId ?? "");
    emailSender.clear();

    // When someone signs up with his address
    await signUp("Mallory", "mallory-password-1", "mallory");

    // Then his account stays, and nothing is sent
    expect(await userIds()).toEqual([brunosId]);
    expect(emailSender.sent).toHaveLength(0);
    expect(await usernames.waitingFor(EMAIL)).toBe(USERNAME);
  });

  it("sends no new link for an address that is already confirmed", async () => {
    await signUpBruno();
    await client.open(lastLink());
    emailSender.clear();

    const resend = await client.postJson("/api/auth/send-verification-email", {
      email: EMAIL,
      callbackURL: CONFIRM_EMAIL_PATH,
    });

    expect(resend.json).toEqual({ status: true });
    expect(emailSender.sent).toHaveLength(0);
  });
});
