import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/matchmaker-api", () => ({
  bearerToken: vi.fn(async () => "test-token"),
}));

import {
  getActiveReportTargets,
  submitReport,
} from "@/lib/reports-api";

const ANIMAL_ID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const fetchMock = vi.fn<typeof fetch>();
const record = {
  id: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  reporter_id: "11111111-1111-1111-1111-111111111111",
  reason: "Unsafe care",
  reported_animal_id: ANIMAL_ID,
  reported_request_id: null,
  reported_conversation_id: null,
  status: "pending",
  created_at: "2026-12-02T10:00:00Z",
};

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

describe("submitReport", () => {
  it("posts one ADR 36 target and the reason with the user's token", async () => {
    answer(201, record);

    const outcome = await submitReport(
      { type: "animal", id: ANIMAL_ID },
      "  Unsafe care  ",
    );

    expect(outcome).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/reports$/);
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(
      JSON.stringify({ reason: "Unsafe care", reported_animal_id: ANIMAL_ID }),
    );
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
  });

  describe("getActiveReportTargets", () => {
    it("loads the user's active targets without exposing report details", async () => {
      const targets = [{ type: "animal", id: ANIMAL_ID }];
      answer(200, targets);

      await expect(getActiveReportTargets()).resolves.toEqual(targets);
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toMatch(/\/me\/reports\/active$/);
      expect(new Headers(init?.headers).get("Authorization")).toBe(
        "Bearer test-token",
      );
      expect(init?.cache).toBe("no-store");
    });

    it("returns no active targets when the endpoint returns invalid or unavailable data", async () => {
      answer(200, [{ type: "person", id: ANIMAL_ID }]);
      await expect(getActiveReportTargets()).resolves.toEqual([]);

      answer(503);
      await expect(getActiveReportTargets()).resolves.toEqual([]);

      fetchMock.mockRejectedValueOnce(new Error("down"));
      await expect(getActiveReportTargets()).resolves.toEqual([]);
    });

    it("returns no active targets when the endpoint responds with invalid JSON", async () => {
      fetchMock.mockResolvedValueOnce(new Response("{", { status: 200 }));

      await expect(getActiveReportTargets()).resolves.toEqual([]);
    });
  });

  it("uses the distinct request and conversation target fields", async () => {
    answer(201, { ...record, reported_animal_id: null, reported_request_id: ANIMAL_ID });
    expect(
      await submitReport({ type: "request", id: ANIMAL_ID }, "Issue"),
    ).toEqual({ ok: true });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      reason: "Issue",
      reported_request_id: ANIMAL_ID,
    });

    answer(201, {
      ...record,
      reported_animal_id: null,
      reported_conversation_id: ANIMAL_ID,
    });
    expect(
      await submitReport({ type: "conversation", id: ANIMAL_ID }, "Issue"),
    ).toEqual({ ok: true });
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      reason: "Issue",
      reported_conversation_id: ANIMAL_ID,
    });
  });

  it("explains a duplicate and reports malformed or unavailable responses", async () => {
    answer(409);
    expect(
      await submitReport({ type: "animal", id: ANIMAL_ID }, "Issue"),
    ).toMatchObject({ problem: "already-reported" });

    answer(201, { unexpected: true });
    expect(
      await submitReport({ type: "animal", id: ANIMAL_ID }, "Issue"),
    ).toMatchObject({ problem: "unavailable" });

    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect(
      await submitReport({ type: "animal", id: ANIMAL_ID }, "Issue"),
    ).toMatchObject({ problem: "unavailable" });
  });

  it("maps missing targets, invalid reasons, and unexpected statuses", async () => {
    answer(404);
    expect(
      await submitReport({ type: "animal", id: ANIMAL_ID }, "Issue"),
    ).toMatchObject({ problem: "not-found" });

    answer(422);
    expect(
      await submitReport({ type: "animal", id: ANIMAL_ID }, "Issue"),
    ).toMatchObject({ problem: "invalid-reason" });

    answer(503);
    expect(
      await submitReport({ type: "animal", id: ANIMAL_ID }, "Issue"),
    ).toMatchObject({ problem: "unavailable" });
  });

  it("reports invalid JSON responses as unavailable", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{", { status: 201 }));

    await expect(
      submitReport({ type: "animal", id: ANIMAL_ID }, "Issue"),
    ).resolves.toMatchObject({ problem: "unavailable" });
  });

  it("does not submit invalid ids or blank reasons", async () => {
    expect(
      await submitReport({ type: "animal", id: "not-an-id" }, "Issue"),
    ).toMatchObject({ problem: "not-found" });
    expect(
      await submitReport({ type: "animal", id: ANIMAL_ID }, "   "),
    ).toMatchObject({ problem: "invalid-reason" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
