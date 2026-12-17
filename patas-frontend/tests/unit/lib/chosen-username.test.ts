import { describe, expect, it, vi } from "vitest";

import {
  ChosenUsernames,
  type SaveUsername,
  type VerificationValues,
} from "@/lib/chosen-username";

// Better Auth's verification table, kept in memory with the same expiry rules.
class MemoryValues implements VerificationValues {
  readonly rows = new Map<string, { value: string; expiresAt: Date }>();
  constructor(private readonly now: () => Date) {}

  async createVerificationValue(data: { identifier: string; value: string; expiresAt: Date }) {
    this.rows.set(data.identifier, { value: data.value, expiresAt: data.expiresAt });
  }

  async findVerificationValue(identifier: string) {
    return this.rows.get(identifier) ?? null;
  }

  async deleteVerificationByIdentifier(identifier: string) {
    this.rows.delete(identifier);
  }

  async consumeVerificationValue(identifier: string) {
    const row = this.rows.get(identifier);
    this.rows.delete(identifier);
    return row && row.expiresAt > this.now() ? row : null;
  }
}

const WEEK_SECONDS = 7 * 24 * 60 * 60;
const CONFIRMED = { email: "bruno@example.com", emailVerified: true };

function setUp(start = new Date("2026-12-14T12:00:00Z")) {
  let now = start;
  const values = new MemoryValues(() => now);
  const usernames = new ChosenUsernames(values, () => now);
  const later = (seconds: number) => {
    now = new Date(now.getTime() + seconds * 1000);
  };
  return { values, usernames, later };
}

const saved = () => vi.fn<SaveUsername>(async () => ({ ok: true }));

describe("ChosenUsernames", () => {
  it("keeps a valid username for the address, whatever its case", async () => {
    const { usernames } = setUp();
    await usernames.remember("Bruno@Example.com", " bruno_s ");
    expect(await usernames.waitingFor("bruno@example.com")).toBe("bruno_s");
  });

  it("keeps only the latest sign-up's choice, and nothing for an invalid one", async () => {
    const { usernames } = setUp();
    await usernames.remember(CONFIRMED.email, "first_choice");
    await usernames.remember(CONFIRMED.email, "second_choice");
    expect(await usernames.waitingFor(CONFIRMED.email)).toBe("second_choice");

    await usernames.remember(CONFIRMED.email, "../x");
    expect(await usernames.waitingFor(CONFIRMED.email)).toBeNull();
    await usernames.remember(CONFIRMED.email, undefined);
    expect(await usernames.waitingFor(CONFIRMED.email)).toBeNull();
  });

  it("lets a username wait for a week and no longer", async () => {
    const { usernames, later } = setUp();
    await usernames.remember(CONFIRMED.email, "bruno_s");
    later(WEEK_SECONDS - 1);
    expect(await usernames.waitingFor(CONFIRMED.email)).toBe("bruno_s");
    later(1);
    expect(await usernames.waitingFor(CONFIRMED.email)).toBeNull();
    const save = saved();
    expect(await usernames.claimFor(CONFIRMED, save)).toEqual({ status: "skipped" });
    expect(save).not.toHaveBeenCalled();
  });

  it("claims the username once for the confirmed account", async () => {
    const { usernames } = setUp();
    await usernames.remember(CONFIRMED.email, "bruno_s");
    const save = saved();

    expect(await usernames.claimFor(CONFIRMED, save)).toEqual({
      status: "claimed",
      username: "bruno_s",
    });
    expect(save).toHaveBeenCalledWith("bruno_s");

    expect(await usernames.claimFor(CONFIRMED, save)).toEqual({ status: "skipped" });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("claims nothing for an account still unconfirmed, and keeps the username waiting", async () => {
    const { usernames } = setUp();
    await usernames.remember(CONFIRMED.email, "bruno_s");
    const save = saved();

    const result = await usernames.claimFor({ ...CONFIRMED, emailVerified: false }, save);

    expect(result).toEqual({ status: "skipped" });
    expect(save).not.toHaveBeenCalled();
    expect(await usernames.waitingFor(CONFIRMED.email)).toBe("bruno_s");
  });

  it("renames nobody who has no username waiting", async () => {
    const { usernames } = setUp();
    await usernames.remember("someone@example.com", "evil_name");
    const save = saved();

    expect(await usernames.claimFor(CONFIRMED, save)).toEqual({ status: "skipped" });
    expect(save).not.toHaveBeenCalled();
  });

  it("says why a username could not be claimed, and does not try again", async () => {
    const { usernames } = setUp();
    await usernames.remember(CONFIRMED.email, "bruno_s");
    const save = vi.fn<SaveUsername>(async () => ({
      ok: false,
      error: "That username is already taken.",
    }));

    expect(await usernames.claimFor(CONFIRMED, save)).toEqual({
      status: "failed",
      username: "bruno_s",
      error: "That username is already taken.",
    });
    expect(await usernames.waitingFor(CONFIRMED.email)).toBeNull();
  });
});
