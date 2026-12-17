import { describe, expect, it } from "vitest";

import type { ChosenUsernames } from "@/lib/chosen-username";
import { type Accounts, SignUpTakeover } from "@/lib/sign-up-takeover";

type Account = { id: string; emailVerified: boolean; signedIn: boolean };

class MemoryAccounts implements Accounts {
  readonly byEmail = new Map<string, Account>();

  async findByEmail(email: string) {
    const found = this.byEmail.get(email);
    return found ? { id: found.id, emailVerified: found.emailVerified } : null;
  }

  async hasSignedIn(userId: string) {
    return [...this.byEmail.values()].some((a) => a.id === userId && a.signedIn);
  }

  async remove(userId: string) {
    for (const [email, account] of this.byEmail) {
      if (account.id === userId) {
        this.byEmail.delete(email);
      }
    }
  }
}

class RecordedUsernames {
  readonly remembered: [string, unknown][] = [];
  async remember(email: string, username: unknown) {
    this.remembered.push([email, username]);
  }
}

const EMAIL = "bruno@example.com";

function setUp(existing?: Partial<Account>) {
  const accounts = new MemoryAccounts();
  if (existing) {
    accounts.byEmail.set(EMAIL, {
      id: "u1",
      emailVerified: false,
      signedIn: false,
      ...existing,
    });
  }
  const usernames = new RecordedUsernames();
  const takeover = new SignUpTakeover(
    accounts,
    usernames as unknown as ChosenUsernames,
  );
  return { accounts, usernames, takeover };
}

describe("SignUpTakeover", () => {
  it("keeps the chosen username of a sign-up for a new address", async () => {
    const { accounts, usernames, takeover } = setUp();
    await takeover.prepare(EMAIL, "bruno_s");
    expect(accounts.byEmail.size).toBe(0);
    expect(usernames.remembered).toEqual([[EMAIL, "bruno_s"]]);
  });

  it("removes an account nobody has confirmed nor signed in to, so the new sign-up gets the address", async () => {
    const { accounts, usernames, takeover } = setUp({});

    await takeover.prepare(EMAIL, "bruno_s");

    expect(accounts.byEmail.has(EMAIL)).toBe(false);
    expect(usernames.remembered).toEqual([[EMAIL, "bruno_s"]]);
  });

  it("leaves a confirmed account alone and keeps no username for it", async () => {
    const { accounts, usernames, takeover } = setUp({ emailVerified: true });
    await takeover.prepare(EMAIL, "evil_name");
    expect(accounts.byEmail.get(EMAIL)?.id).toBe("u1");
    expect(usernames.remembered).toEqual([]);
  });

  it("leaves an unconfirmed account that was signed in to (from before US-45) alone", async () => {
    const { accounts, usernames, takeover } = setUp({ signedIn: true });
    await takeover.prepare(EMAIL, "evil_name");
    expect(accounts.byEmail.get(EMAIL)?.id).toBe("u1");
    expect(usernames.remembered).toEqual([]);
  });
});
