import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/matchmaker-api", () => ({
  bearerToken: vi.fn(async () => "test-token"),
}));

import { getApplicationTimeline } from "@/lib/adoption-api";

const ID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const ENTRY = {
  id: "11111111-1111-1111-1111-111111111111",
  kind: "request_sent",
  actor_role: "applicant",
  note: "Hello!",
  created_at: "2026-12-16T10:00:00Z",
};

describe("getApplicationTimeline", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.clearAllMocks();
  });

  it("returns not-found without calling fetch for an invalid UUID", async () => {
    const result = await getApplicationTimeline("not-a-uuid");
    expect(result).toEqual({ kind: "not-found" });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("returns entries on 200", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(JSON.stringify([ENTRY]), { status: 200 }),
    );

    const result = await getApplicationTimeline(ID);

    expect(result).toEqual({ kind: "ok", entries: [ENTRY] });
  });

  it("returns not-found on 404", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response("Not Found", { status: 404 }),
    );

    expect(await getApplicationTimeline(ID)).toEqual({ kind: "not-found" });
  });

  it("returns unavailable on server error, network failure, or bad payload", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response("Server error", { status: 500 }),
    );
    expect(await getApplicationTimeline(ID)).toEqual({ kind: "unavailable" });

    vi.mocked(globalThis.fetch).mockRejectedValue(new Error("offline"));
    expect(await getApplicationTimeline(ID)).toEqual({ kind: "unavailable" });

    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(JSON.stringify([{ bad: true }]), { status: 200 }),
    );
    expect(await getApplicationTimeline(ID)).toEqual({ kind: "unavailable" });
  });
});
