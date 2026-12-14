import { verifyJWT } from "better-auth/crypto";

import { LINK_ALREADY_USED, withLinkError } from "./email-verification";

// Whether an address is already confirmed (Better Auth's `emailVerified`).
export interface ConfirmedAddresses {
  isConfirmed(email: string): Promise<boolean>;
}

/**
 * US-45: a confirmation link that was already used is refused (ADR 0046).
 *
 * Better Auth's links are signed tokens with no record of their use, and it sends a
 * link for an address that is already confirmed on to its callback as if it had just
 * worked. This guard runs before Better Auth's `/verify-email` and answers where such
 * a link goes instead.
 */
export class UsedConfirmationLinkGuard {
  private readonly secret: string;
  private readonly addresses: ConfirmedAddresses;

  constructor(secret: string, addresses: ConfirmedAddresses) {
    this.secret = secret;
    this.addresses = addresses;
  }

  // The page to send the link to, or null to leave the link to Better Auth.
  async redirectFor(query: Record<string, unknown> | undefined): Promise<string | null> {
    const token = query?.token;
    const callbackURL = query?.callbackURL;
    if (typeof token !== "string" || typeof callbackURL !== "string") {
      return null;
    }
    // Expired or forged tokens get Better Auth's own error. Changing the address
    // (`updateTo`) is not part of US-45.
    const payload = await verifyJWT(token, this.secret);
    if (typeof payload?.email !== "string" || payload.updateTo !== undefined) {
      return null;
    }
    if (!(await this.addresses.isConfirmed(payload.email))) {
      return null;
    }
    return withLinkError(callbackURL, LINK_ALREADY_USED);
  }
}
