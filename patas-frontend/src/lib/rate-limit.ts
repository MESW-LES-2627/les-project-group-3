export const PASSWORD_RESET_RATE_LIMIT_DEFAULTS = {
  max: 3,
  windowSeconds: 900,
} as const;

export const PASSWORD_RESET_TOO_MANY_REQUESTS =
  "Too many password reset requests. Please wait a moment and try again.";

export const USERNAME_TOO_MANY_REQUESTS =
  "Too many requests. Please wait a moment and try again.";

export type PasswordResetRateLimit = {
  readonly max: number;
  readonly windowSeconds: number;
};

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) {
    return fallback;
  }
  const trimmed = raw.trim();
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isInteger(parsed) && parsed > 0 && String(parsed) === trimmed
    ? parsed
    : fallback;
}

export function passwordResetRateLimitFromEnv(
  env: Record<string, string | undefined> = process.env,
): PasswordResetRateLimit {
  return {
    max: parsePositiveInt(
      env.PASSWORD_RESET_RATE_LIMIT_MAX,
      PASSWORD_RESET_RATE_LIMIT_DEFAULTS.max,
    ),
    windowSeconds: parsePositiveInt(
      env.PASSWORD_RESET_RATE_LIMIT_WINDOW_SECONDS,
      PASSWORD_RESET_RATE_LIMIT_DEFAULTS.windowSeconds,
    ),
  };
}
