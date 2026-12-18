import { signJWT } from "better-auth/crypto";
import { describe, expect, it } from "vitest";

import {
  type ConfirmedAddresses,
  UsedConfirmationLinkGuard,
} from "@/lib/confirmation-link-guard";

const SECRET = "unit-test-secret-with-at-least-32-characters";
const CALLBACK = "/confirm-email?username=bruno_s";

// Real signed tokens, as Better Auth makes them; only the address book is in memory.
class AddressBook implements ConfirmedAddresses {
  private readonly confirmed: Set<string>;

  constructor(...confirmed: string[]) {
    this.confirmed = new Set(confirmed);
  }

  async isConfirmed(email: string): Promise<boolean> {
    return this.confirmed.has(email);
  }
}

function tokenFor(email: string, extra: Record<string, unknown> = {}, expiresIn = 3600) {
  return signJWT({ email, ...extra }, SECRET, expiresIn);
}

describe("UsedConfirmationLinkGuard", () => {
  const guard = new UsedConfirmationLinkGuard(
    SECRET,
    new AddressBook("bruno@example.com"),
  );

  it("refuses a link for an address that is already confirmed", async () => {
    const token = await tokenFor("bruno@example.com");
    expect(await guard.redirectFor({ token, callbackURL: CALLBACK })).toBe(
      "/confirm-email?username=bruno_s&error=ALREADY_USED",
    );
  });

  it("leaves a link for an address still waiting to Better Auth", async () => {
    const token = await tokenFor("carla@example.com");
    expect(await guard.redirectFor({ token, callbackURL: CALLBACK })).toBeNull();
  });

  it("leaves expired, forged and malformed tokens to Better Auth's own errors", async () => {
    const expired = await tokenFor("bruno@example.com", {}, -60);
    const forged = await signJWT(
      { email: "bruno@example.com" },
      "another-secret-with-at-least-32-characters",
      3600,
    );
    for (const token of [expired, forged, "not-a-token"]) {
      expect(await guard.redirectFor({ token, callbackURL: CALLBACK })).toBeNull();
    }
  });

  it("leaves links that change an address, or carry no address, to Better Auth", async () => {
    const change = await tokenFor("bruno@example.com", { updateTo: "new@example.com" });
    const noEmail = await signJWT({ sub: "x" }, SECRET, 3600);
    expect(await guard.redirectFor({ token: change, callbackURL: CALLBACK })).toBeNull();
    expect(await guard.redirectFor({ token: noEmail, callbackURL: CALLBACK })).toBeNull();
  });

  it("never sends a used link off the site", async () => {
    const token = await tokenFor("bruno@example.com");
    expect(
      await guard.redirectFor({ token, callbackURL: "https://evil.example/" }),
    ).toBeNull();
  });

  it("ignores a request without a single token and callback", async () => {
    const token = await tokenFor("bruno@example.com");
    expect(await guard.redirectFor(undefined)).toBeNull();
    expect(await guard.redirectFor({ token })).toBeNull();
    expect(await guard.redirectFor({ token: [token, token], callbackURL: CALLBACK })).toBeNull();
  });
});
