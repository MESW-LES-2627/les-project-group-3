import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/matchmaker-api", () => ({
  bearerToken: vi.fn().mockResolvedValue("test-token"),
}));
vi.mock("@/lib/backend", () => ({
  backendUrl: () => "http://backend.test",
}));

import { SWIPE_MESSAGES } from "@/lib/matchmaker-swipes";
import { getSwipeFeed } from "@/lib/matchmaker-swipes-api";
import {
  PASSWORD_RESET_RATE_LIMIT_DEFAULTS,
  USERNAME_TOO_MANY_REQUESTS,
  passwordResetRateLimitFromEnv,
} from "@/lib/rate-limit";
import { REPORT_MESSAGES } from "@/lib/reporting";
import { submitReport } from "@/lib/reports-api";
import { isUsernameAvailable } from "@/lib/username-api";

const TARGET_ID = "11111111-1111-4111-8111-111111111111";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("passwordResetRateLimitFromEnv", () => {
  it("falls back to defaults when env vars are missing or invalid", () => {
    expect(passwordResetRateLimitFromEnv({})).toEqual(
      PASSWORD_RESET_RATE_LIMIT_DEFAULTS,
    );
    expect(
      passwordResetRateLimitFromEnv({
        PASSWORD_RESET_RATE_LIMIT_MAX: "0",
        PASSWORD_RESET_RATE_LIMIT_WINDOW_SECONDS: "-5",
      }),
    ).toEqual(PASSWORD_RESET_RATE_LIMIT_DEFAULTS);
    expect(
      passwordResetRateLimitFromEnv({
        PASSWORD_RESET_RATE_LIMIT_MAX: "3abc",
        PASSWORD_RESET_RATE_LIMIT_WINDOW_SECONDS: "not-a-number",
      }),
    ).toEqual(PASSWORD_RESET_RATE_LIMIT_DEFAULTS);
  });

  it("parses valid positive integer env vars", () => {
    expect(
      passwordResetRateLimitFromEnv({
        PASSWORD_RESET_RATE_LIMIT_MAX: "5",
        PASSWORD_RESET_RATE_LIMIT_WINDOW_SECONDS: "120",
      }),
    ).toEqual({ max: 5, windowSeconds: 120 });
  });
});

describe("429 Too Many Requests handling across API clients", () => {
  it("returns a clear rate-limit error on username availability 429", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 429 })),
    );

    const result = await isUsernameAvailable("ana");

    expect(result).toEqual({ ok: false, error: USERNAME_TOO_MANY_REQUESTS });
  });

  it("returns rate-limited on Matchmaker swipe feed 429", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 429 })),
    );

    const result = await getSwipeFeed();

    expect(result).toEqual({
      ok: false,
      problem: "rate-limited",
      message: SWIPE_MESSAGES["rate-limited"],
    });
  });

  it("returns rate-limited on report submission 429", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 429 })),
    );

    const result = await submitReport(
      { type: "animal", id: TARGET_ID },
      "Suspicious listing",
    );

    expect(result).toEqual({
      ok: false,
      problem: "rate-limited",
      message: REPORT_MESSAGES["rate-limited"],
    });
  });
});
