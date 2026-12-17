import type { ChosenUsernames } from "./chosen-username";

// The accounts as a sign-up sees them (Better Auth's user and session tables).
export interface Accounts {
  findByEmail(email: string): Promise<{ id: string; emailVerified: boolean } | null>;
  hasSignedIn(userId: string): Promise<boolean>;
  remove(userId: string): Promise<void>;
}

/**
 * US-45: a sign-up for an address that nobody has confirmed takes the address over
 * (ADR 0048).
 *
 * Otherwise whoever registered the address first keeps the password they chose, and
 * gets the account the moment its owner confirms it. An account that was never
 * confirmed nor signed in to holds nothing: unconfirmed people never reach the
 * backend. A confirmed account, or one signed in to before US-45, is left alone, and
 * Better Auth answers that sign-up like a new one and sends nothing.
 */
export class SignUpTakeover {
  private readonly accounts: Accounts;
  private readonly usernames: ChosenUsernames;

  constructor(accounts: Accounts, usernames: ChosenUsernames) {
    this.accounts = accounts;
    this.usernames = usernames;
  }

  // Runs before Better Auth handles the sign-up.
  async prepare(email: string, username: unknown): Promise<void> {
    const existing = await this.accounts.findByEmail(email);
    if (existing) {
      if (existing.emailVerified || (await this.accounts.hasSignedIn(existing.id))) {
        return;
      }
      await this.accounts.remove(existing.id);
    }
    await this.usernames.remember(email, username);
  }
}
