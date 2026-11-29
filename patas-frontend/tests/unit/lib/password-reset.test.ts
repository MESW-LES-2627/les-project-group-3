import { describe, expect, it } from "vitest";

import {
  buildPasswordResetEmail,
  INVALID_RESET_LINK_MESSAGE,
  mapResetPasswordError,
  parseResetSearchParams,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  validateNewPassword,
} from "@/lib/password-reset";

describe("validateNewPassword", () => {
  it("rejects passwords shorter than the minimum length", () => {
    const result = validateNewPassword("1234567", "1234567");
    expect(result).toEqual({
      ok: false,
      error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`,
    });
  });

  it("rejects passwords longer than the maximum length", () => {
    const tooLong = "a".repeat(PASSWORD_MAX_LENGTH + 1);
    const result = validateNewPassword(tooLong, tooLong);
    expect(result).toEqual({
      ok: false,
      error: `Password must be at most ${PASSWORD_MAX_LENGTH} characters long.`,
    });
  });

  it("rejects mismatched confirmation", () => {
    const result = validateNewPassword("new-password-1", "new-password-2");
    expect(result).toEqual({ ok: false, error: "Passwords do not match." });
  });

  it("accepts a matching password within bounds", () => {
    const result = validateNewPassword("valid-pass-123", "valid-pass-123");
    expect(result).toEqual({ ok: true, password: "valid-pass-123" });
  });
});

describe("parseResetSearchParams", () => {
  it("returns invalid when Better Auth redirects with an error query param", () => {
    expect(parseResetSearchParams({ error: "INVALID_TOKEN" })).toEqual({
      status: "invalid",
      message: INVALID_RESET_LINK_MESSAGE,
    });
  });

  it("returns invalid when token is missing or blank", () => {
    expect(parseResetSearchParams({})).toEqual({
      status: "invalid",
      message: INVALID_RESET_LINK_MESSAGE,
    });
    expect(parseResetSearchParams({ token: "   " })).toEqual({
      status: "invalid",
      message: INVALID_RESET_LINK_MESSAGE,
    });
  });

  it("returns ready with the trimmed token, including array params", () => {
    expect(parseResetSearchParams({ token: [" abc123 ", "ignored"] })).toEqual({
      status: "ready",
      token: "abc123",
    });
  });
});

describe("buildPasswordResetEmail", () => {
  it("formats greeting, link, default 1-hour expiry, and escaped HTML", () => {
    const email = buildPasswordResetEmail({
      to: "bruno@example.com",
      name: "Bruno <Silva>",
      url: "https://patas.test/api/auth/reset-password/tok?a=1&b=2",
    });

    expect(email.to).toBe("bruno@example.com");
    expect(email.subject).toBe("Reset your Patas password");
    expect(email.text).toContain("Hi Bruno <Silva>,");
    expect(email.text).toContain("valid for 1 hour");
    expect(email.text).toContain(
      "https://patas.test/api/auth/reset-password/tok?a=1&b=2",
    );
    expect(email.html).toContain("Hi Bruno &lt;Silva&gt;,");
    expect(email.html).toContain(
      'href="https://patas.test/api/auth/reset-password/tok?a=1&amp;b=2"',
    );
  });

  it("handles blank name and non-default expiry durations", () => {
    const twoHours = buildPasswordResetEmail({
      to: "a@example.com",
      name: "  ",
      url: "https://patas.test/r",
      expiresInSeconds: 7200,
    });
    expect(twoHours.text).toContain("Hi,");
    expect(twoHours.text).toContain("valid for 2 hours");

    const oneMinute = buildPasswordResetEmail({
      to: "a@example.com",
      name: "Ana",
      url: "https://patas.test/r",
      expiresInSeconds: 30,
    });
    expect(oneMinute.text).toContain("valid for 1 minute");

    const fifteenMinutes = buildPasswordResetEmail({
      to: "a@example.com",
      name: "Ana",
      url: "https://patas.test/r",
      expiresInSeconds: 900,
    });
    expect(fifteenMinutes.text).toContain("valid for 15 minutes");
  });
});

describe("mapResetPasswordError", () => {
  it("marks invalid and expired token errors as tokenInvalid", () => {
    expect(mapResetPasswordError({ code: "INVALID_TOKEN" })).toEqual({
      message: INVALID_RESET_LINK_MESSAGE,
      tokenInvalid: true,
    });
    expect(mapResetPasswordError({ code: "EXPIRED_TOKEN" })).toEqual({
      message: INVALID_RESET_LINK_MESSAGE,
      tokenInvalid: true,
    });
  });

  it("maps password length errors from Better Auth", () => {
    expect(mapResetPasswordError({ code: "PASSWORD_TOO_SHORT" })).toEqual({
      message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`,
      tokenInvalid: false,
    });
    expect(mapResetPasswordError({ code: "PASSWORD_TOO_LONG" })).toEqual({
      message: `Password must be at most ${PASSWORD_MAX_LENGTH} characters long.`,
      tokenInvalid: false,
    });
  });

  it("falls back to server message or a generic message", () => {
    expect(mapResetPasswordError({ message: "Too many requests" })).toEqual({
      message: "Too many requests",
      tokenInvalid: false,
    });
    expect(mapResetPasswordError({})).toEqual({
      message: "Could not reset your password. Please try again.",
      tokenInvalid: false,
    });
  });
});
