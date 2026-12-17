import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/matchmaker-api", () => ({
  bearerToken: vi.fn().mockResolvedValue("test-token"),
}));
vi.mock("@/lib/backend", () => ({
  backendUrl: () => "http://backend.test",
}));

import {
  QUICK_REQUEST_OPTIONS,
  SEND_MESSAGES,
  isQuickRequestKind,
} from "@/lib/conversation";
import { postQuickRequest } from "@/lib/conversation-api";

const APP_ID = "11111111-1111-4111-8111-111111111111";

const VALID_MESSAGE = {
  id: "22222222-2222-4222-8222-222222222222",
  application_id: APP_ID,
  sender_id: "33333333-3333-4333-8333-333333333333",
  sender_name: "Ana",
  sender_username: "ana",
  kind: "text",
  body: "Could you share some photos of your home?",
  file: null,
  sent_at: "2026-12-17T11:00:00Z",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("isQuickRequestKind", () => {
  it("accepts only the three predefined kinds", () => {
    expect(QUICK_REQUEST_OPTIONS.map((o) => o.kind)).toEqual([
      "home_photos",
      "other_pets_photos",
      "meeting",
    ]);
    for (const option of QUICK_REQUEST_OPTIONS) {
      expect(isQuickRequestKind(option.kind)).toBe(true);
    }
    expect(isQuickRequestKind("bank_details")).toBe(false);
    expect(isQuickRequestKind(null)).toBe(false);
    expect(isQuickRequestKind(123)).toBe(false);
  });
});

describe("postQuickRequest", () => {
  it("rejects an invalid application id without calling fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const outcome = await postQuickRequest("not-a-uuid", "home_photos");

    expect(outcome).toEqual({
      ok: false,
      problem: "not-found",
      message: SEND_MESSAGES["not-found"],
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts the kind and returns the created message on 201", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(VALID_MESSAGE), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const outcome = await postQuickRequest(APP_ID, "home_photos");

    expect(outcome).toEqual({ ok: true, message: VALID_MESSAGE });
    expect(fetchMock).toHaveBeenCalledWith(
      `http://backend.test/applications/${APP_ID}/quick-requests`,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ kind: "home_photos" }),
      }),
    );
  });

  it("returns unavailable when a 201 payload is malformed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 201 })),
    );

    const outcome = await postQuickRequest(APP_ID, "home_photos");

    expect(outcome).toEqual({
      ok: false,
      problem: "unavailable",
      message: SEND_MESSAGES.unavailable,
    });
  });

  it.each([
    [403, "forbidden"],
    [404, "not-found"],
    [409, "closed"],
    [500, "unavailable"],
  ] as const)("maps HTTP %i to %s", async (status, problem) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status })),
    );

    const outcome = await postQuickRequest(APP_ID, "meeting");

    expect(outcome).toEqual({
      ok: false,
      problem,
      message: SEND_MESSAGES[problem],
    });
  });

  it("returns unavailable when fetch throws", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    const outcome = await postQuickRequest(APP_ID, "other_pets_photos");

    expect(outcome).toEqual({
      ok: false,
      problem: "unavailable",
      message: SEND_MESSAGES.unavailable,
    });
  });
});
