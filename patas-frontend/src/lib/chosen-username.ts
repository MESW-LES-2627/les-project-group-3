import { parseUsername } from "./username";

// US-45 (ADR 0046): there is no session at sign-up, so the username chosen there is
// kept with the address until the confirmed account is first used, by whichever link
// or log-in that happens.

export const CHOSEN_USERNAME_TTL_SECONDS = 7 * 24 * 60 * 60;

// The part of Better Auth's verification table this needs. Its internal adapter fits.
export interface VerificationValues {
  createVerificationValue(data: {
    identifier: string;
    value: string;
    expiresAt: Date;
  }): Promise<unknown>;
  findVerificationValue(
    identifier: string,
  ): Promise<{ value: string; expiresAt: Date } | null>;
  deleteVerificationByIdentifier(identifier: string): Promise<void>;
  // Reads and deletes in one step, and answers null once the value has expired.
  consumeVerificationValue(identifier: string): Promise<{ value: string } | null>;
}

export type ClaimResult =
  | { readonly status: "claimed"; readonly username: string }
  | { readonly status: "skipped" }
  | { readonly status: "failed"; readonly username: string; readonly error: string };

export type SaveUsername = (
  username: string,
) => Promise<{ ok: true } | { ok: false; error: string }>;

type SignedInUser = { readonly email: string; readonly emailVerified: boolean };

export class ChosenUsernames {
  private readonly values: VerificationValues;
  private readonly now: () => Date;

  constructor(values: VerificationValues, now: () => Date = () => new Date()) {
    this.values = values;
    this.now = now;
  }

  private static identifier(email: string): string {
    return `chosen-username:${email.toLowerCase()}`;
  }

  // Replaces what an earlier sign-up for the same address chose, if anything.
  async remember(email: string, raw: unknown): Promise<void> {
    const identifier = ChosenUsernames.identifier(email);
    await this.values.deleteVerificationByIdentifier(identifier);
    const parsed = parseUsername(raw);
    if (!parsed.ok) {
      return;
    }
    await this.values.createVerificationValue({
      identifier,
      value: parsed.username,
      expiresAt: new Date(this.now().getTime() + CHOSEN_USERNAME_TTL_SECONDS * 1000),
    });
  }

  // The username still waiting for this address, without claiming it.
  async waitingFor(email: string): Promise<string | null> {
    const found = await this.values.findVerificationValue(
      ChosenUsernames.identifier(email),
    );
    return found && found.expiresAt > this.now() ? found.value : null;
  }

  // Claimed once, and only by the confirmed account of that address. The username
  // comes from its own sign-up, never from a link, so a crafted link renames nobody.
  async claimFor(user: SignedInUser, save: SaveUsername): Promise<ClaimResult> {
    if (!user.emailVerified) {
      return { status: "skipped" };
    }
    const waiting = await this.values.consumeVerificationValue(
      ChosenUsernames.identifier(user.email),
    );
    if (!waiting) {
      return { status: "skipped" };
    }
    // Someone may have taken it since the check at sign-up: the account keeps the
    // username made from the name, which can be changed on the profile.
    const outcome = await save(waiting.value);
    return outcome.ok
      ? { status: "claimed", username: waiting.value }
      : { status: "failed", username: waiting.value, error: outcome.error };
  }
}
