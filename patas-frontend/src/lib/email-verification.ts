import { escapeHtml, formatExpiry, greetingFor } from "./email-format";
import type { EmailMessage } from "./email-sender";

// US-45: an account is used only after its email address is confirmed (ADR 0046).
// Better Auth calls it "verification"; the screens say "confirm".

export const CONFIRM_TOKEN_TTL_SECONDS = 24 * 60 * 60;

// Every confirmation link ends on this page, with ?error= when the link is refused.
export const CONFIRM_EMAIL_PATH = "/confirm-email";

// Our code for a link whose address is already confirmed. Better Auth's own codes
// are TOKEN_EXPIRED and INVALID_TOKEN (and USER_NOT_FOUND, shown as invalid).
export const LINK_ALREADY_USED = "ALREADY_USED";

export const EMAIL_NOT_CONFIRMED =
  "Confirm your email address before you log in. We have sent you a new link: check your inbox.";

export const RESEND_CONFIRMATION =
  "If that address has an account waiting to be confirmed, we have sent it a new link.";

// Signing up with an address that already has a confirmed account answers like a new
// one and sends nothing, so nobody learns which addresses are registered.
export const EXISTING_ACCOUNT_NOTE =
  "If you already have an account with this address, no link was sent: log in or reset your password instead.";

export function checkYourEmailMessage(email: string): string {
  return `We have sent a link to ${email}. Open it within ${formatExpiry(CONFIRM_TOKEN_TTL_SECONDS)} to confirm your address and start using Patas.`;
}

export type LinkProblem = "used" | "expired" | "invalid";

export const LINK_PROBLEM_MESSAGES: Record<LinkProblem, string> = {
  used: "This confirmation link was already used: your email address is confirmed.",
  expired: "This confirmation link has expired. Ask for a new one below.",
  invalid: "This confirmation link is not valid. Ask for a new one below.",
};

// Only paths on this site: "/x", never "//host" or an absolute URL.
function sitePath(value: string): URL | null {
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return null;
  }
  const reference = "https://patas.invalid";
  const url = new URL(value, reference);
  return url.origin === reference ? url : null;
}

// The register page sends the username chosen at sign-up in the callback, the one
// part of the request Better Auth passes on. It waits on the server from there, so
// the emailed link never carries it.
export function confirmEmailCallback(username: string): string {
  const query = new URLSearchParams({ username });
  return `${CONFIRM_EMAIL_PATH}?${query}`;
}

export function usernameInCallback(callbackURL: unknown): string | undefined {
  const url = typeof callbackURL === "string" ? sitePath(callbackURL) : null;
  if (url?.pathname !== CONFIRM_EMAIL_PATH) {
    return undefined;
  }
  return url.searchParams.get("username") ?? undefined;
}

// Better Auth builds the link with the callback the request gave, or "/" when it gave
// none (a blocked sign-in). Every link sent leads to the confirmation page instead,
// which is the one place that says whether it worked.
export function toConfirmationLink(url: string): string {
  const link = new URL(url);
  link.searchParams.set("callbackURL", CONFIRM_EMAIL_PATH);
  return link.toString();
}

// The callback with ?error=code, or null when the callback is not a path on this site.
export function withLinkError(callbackURL: string, code: string): string | null {
  const url = sitePath(callbackURL);
  if (!url) {
    return null;
  }
  url.searchParams.set("error", code);
  return `${url.pathname}${url.search}${url.hash}`;
}

// What went wrong with the link that led to the confirmation page, or null if it worked.
export function linkProblemOf(error: string | string[] | undefined): LinkProblem | null {
  const code = Array.isArray(error) ? error[0] : error;
  if (!code) {
    return null;
  }
  if (code === LINK_ALREADY_USED) {
    return "used";
  }
  if (code === "TOKEN_EXPIRED") {
    return "expired";
  }
  return "invalid";
}

export type ConfirmationEmailInput = {
  readonly to: string;
  readonly name: string;
  readonly url: string;
  readonly expiresInSeconds?: number;
};

export function buildConfirmationEmail(
  input: ConfirmationEmailInput,
): EmailMessage {
  const expiry = formatExpiry(input.expiresInSeconds ?? CONFIRM_TOKEN_TTL_SECONDS);
  const greeting = greetingFor(input.name);
  const subject = "Confirm your email address for Patas";
  const text = [
    greeting,
    "",
    "Please confirm that this is your email address to start using Patas.",
    `Open this link to confirm it (valid for ${expiry}):`,
    input.url,
    "",
    "If you did not create a Patas account, you can safely ignore this email.",
  ].join("\n");

  const safeUrl = escapeHtml(input.url);
  const html = [
    `<p>${escapeHtml(greeting)}</p>`,
    "<p>Please confirm that this is your email address to start using Patas.</p>",
    `<p><a href="${safeUrl}">Confirm your email address</a> (valid for ${expiry}).</p>`,
    "<p>If you did not create a Patas account, you can safely ignore this email.</p>",
  ].join("");

  return { to: input.to, subject, text, html };
}

type AuthError = {
  readonly code?: string | null;
  readonly status?: number | null;
  readonly message?: string | null;
};

export function signInErrorMessage(error: AuthError): string {
  if (error.code === "EMAIL_NOT_VERIFIED") {
    return EMAIL_NOT_CONFIRMED;
  }
  return error.message?.trim() || "Login failed";
}

export function resendErrorMessage(error: AuthError): string {
  if (error.status === 429) {
    return "You asked for several links in a short time. Wait a minute and try again.";
  }
  return error.message?.trim() || "Could not send a new link. Please try again.";
}
