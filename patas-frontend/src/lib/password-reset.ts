import type { EmailMessage } from "./email-sender";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const RESET_TOKEN_TTL_SECONDS = 60 * 60;

export const RESET_REQUEST_CONFIRMATION =
  "If an account exists for that email, we have sent a link to reset your password.";

export const INVALID_RESET_LINK_MESSAGE =
  "This password reset link is invalid, expired, or has already been used. Request a new one to try again.";

export type PasswordValidationResult =
  | { readonly ok: true; readonly password: string }
  | { readonly ok: false; readonly error: string };

export function validateNewPassword(
  password: string,
  confirmPassword: string,
): PasswordValidationResult {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return {
      ok: false,
      error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`,
    };
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return {
      ok: false,
      error: `Password must be at most ${PASSWORD_MAX_LENGTH} characters long.`,
    };
  }
  if (password !== confirmPassword) {
    return { ok: false, error: "Passwords do not match." };
  }
  return { ok: true, password };
}

export type ResetPageState =
  | { readonly status: "ready"; readonly token: string }
  | { readonly status: "invalid"; readonly message: string };

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parseResetSearchParams(params: {
  token?: string | string[];
  error?: string | string[];
}): ResetPageState {
  const error = firstValue(params.error);
  if (error) {
    return { status: "invalid", message: INVALID_RESET_LINK_MESSAGE };
  }
  const token = firstValue(params.token)?.trim();
  if (!token) {
    return { status: "invalid", message: INVALID_RESET_LINK_MESSAGE };
  }
  return { status: "ready", token };
}

export type ResetEmailInput = {
  readonly to: string;
  readonly name: string;
  readonly url: string;
  readonly expiresInSeconds?: number;
};

function formatExpiry(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes >= 60 && minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? "1 hour" : `${hours} hours`;
  }
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildPasswordResetEmail(input: ResetEmailInput): EmailMessage {
  const expiry = formatExpiry(input.expiresInSeconds ?? RESET_TOKEN_TTL_SECONDS);
  const greeting = input.name.trim() ? `Hi ${input.name.trim()},` : "Hi,";
  const subject = "Reset your Patas password";
  const text = [
    greeting,
    "",
    "We received a request to reset your Patas password.",
    `Open this link to choose a new password (valid for ${expiry}):`,
    input.url,
    "",
    "If you did not ask for this, you can safely ignore this email.",
  ].join("\n");

  const safeUrl = escapeHtml(input.url);
  const html = [
    `<p>${escapeHtml(greeting)}</p>`,
    "<p>We received a request to reset your Patas password.</p>",
    `<p><a href="${safeUrl}">Reset your password</a> (valid for ${expiry}).</p>`,
    "<p>If you did not ask for this, you can safely ignore this email.</p>",
  ].join("");

  return { to: input.to, subject, text, html };
}

export type ResetErrorInfo = {
  readonly message: string;
  readonly tokenInvalid: boolean;
};

export function mapResetPasswordError(error: {
  code?: string | null;
  message?: string | null;
}): ResetErrorInfo {
  switch (error.code) {
    case "INVALID_TOKEN":
    case "EXPIRED_TOKEN":
      return { message: INVALID_RESET_LINK_MESSAGE, tokenInvalid: true };
    case "PASSWORD_TOO_SHORT":
      return {
        message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`,
        tokenInvalid: false,
      };
    case "PASSWORD_TOO_LONG":
      return {
        message: `Password must be at most ${PASSWORD_MAX_LENGTH} characters long.`,
        tokenInvalid: false,
      };
    default:
      return {
        message:
          error.message?.trim() ||
          "Could not reset your password. Please try again.",
        tokenInvalid: false,
      };
  }
}
