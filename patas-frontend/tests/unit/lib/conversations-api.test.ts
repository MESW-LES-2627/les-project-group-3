import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Only the sign-in boundary and the network are replaced.
vi.mock("@/lib/matchmaker-api", () => ({
  bearerToken: vi.fn(async () => "test-token"),
}));

import { getConversations } from "@/lib/conversations-api";

const row = {
  application_id: "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e",
  animal_name: "Rex",
  animal_photo_url: null,
  status: "accepted",
  my_role: "applicant",
  other_name: "Ana",
  other_username: "ana",
  other_photo_url: null,
  accepted_at: "2026-12-01T09:00:00Z",
  last_message: { kind: "text", body: "Hi", sent_at: "2026-12-01T10:00:00Z" },
};

const fetchMock = vi.fn<typeof fetch>();

function answer(status: number, body?: unknown) {
  fetchMock.mockResolvedValueOnce(
    body === undefined
      ? new Response(null, { status })
      : Response.json(body, { status }),
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getConversations", () => {
  it("returns my conversations, asking with my token", async () => {
    answer(200, [row]);

    expect(await getConversations()).toEqual({
      kind: "ok",
      conversations: [row],
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/me\/conversations$/);
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
  });

  it("is unavailable on an error status, a malformed row or a network failure", async () => {
    answer(500);
    expect(await getConversations()).toEqual({ kind: "unavailable" });

    answer(200, [row, { application_id: "x" }]);
    expect(await getConversations()).toEqual({ kind: "unavailable" });

    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect(await getConversations()).toEqual({ kind: "unavailable" });
  });
});
