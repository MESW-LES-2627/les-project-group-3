import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Only the sign-in boundary and the network are replaced: how each backend answer
// becomes something the log can show is the code under test.
vi.mock("@/lib/matchmaker-api", () => ({
  bearerToken: vi.fn(async () => "test-token"),
}));

import {
  addLogEntry,
  deleteLogEntry,
  editLogEntry,
  getLog,
} from "@/lib/conversation-log-api";
import { LOG_MESSAGES } from "@/lib/conversation-log";

const ID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const ENTRY = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const fetchMock = vi.fn<typeof fetch>();

const stored = {
  id: ENTRY,
  entry_date: "2026-12-06",
  body: "Vet at 10h",
  created_at: "2026-12-02T10:00:00Z",
  updated_at: "2026-12-02T10:00:00Z",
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

describe("getLog", () => {
  it("reads the caller's log with the signed-in person's token", async () => {
    answer(200, [stored]);

    expect(await getLog(ID)).toEqual({ kind: "ok", entries: [stored] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(new RegExp(`/applications/${ID}/log$`));
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
  });

  it("tells a missing log from an unreachable backend", async () => {
    answer(404, { detail: "Conversation not found" });
    expect(await getLog(ID)).toEqual({ kind: "not-found" });

    answer(500);
    expect(await getLog(ID)).toEqual({ kind: "unavailable" });

    fetchMock.mockRejectedValueOnce(new TypeError("network"));
    expect(await getLog(ID)).toEqual({ kind: "unavailable" });
  });

  it("does not call the backend for an id that is not one", async () => {
    expect(await getLog("../admin")).toEqual({ kind: "not-found" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("writing to the log", () => {
  it("adds an entry with its date and text", async () => {
    answer(201, stored);

    expect(await addLogEntry(ID, "2026-12-06", "Vet at 10h")).toEqual({
      ok: true,
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(new RegExp(`/applications/${ID}/log$`));
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      entry_date: "2026-12-06",
      body: "Vet at 10h",
    });
  });

  it("changes and deletes one entry by its id", async () => {
    answer(200, stored);
    expect(await editLogEntry(ID, ENTRY, "2026-12-07", "Vet at 11h")).toEqual({
      ok: true,
    });
    expect(fetchMock.mock.calls[0][1]?.method).toBe("PUT");
    expect(String(fetchMock.mock.calls[0][0])).toMatch(
      new RegExp(`/applications/${ID}/log/${ENTRY}$`),
    );

    answer(204);
    expect(await deleteLogEntry(ID, ENTRY)).toEqual({ ok: true });
    expect(fetchMock.mock.calls[1][1]?.method).toBe("DELETE");
  });

  it("names what went wrong", async () => {
    answer(409, { detail: { code: "conversation_closed" } });
    expect(await addLogEntry(ID, "2026-12-06", "Late")).toEqual({
      ok: false,
      problem: "closed",
      message: LOG_MESSAGES.closed,
    });

    answer(404);
    expect(await deleteLogEntry(ID, ENTRY)).toMatchObject({
      problem: "not-found",
    });

    answer(422);
    expect(await addLogEntry(ID, "2026-12-06", "ok")).toMatchObject({
      problem: "bad-date",
    });

    fetchMock.mockRejectedValueOnce(new TypeError("network"));
    expect(await addLogEntry(ID, "2026-12-06", "ok")).toMatchObject({
      problem: "unavailable",
    });
  });

  it("refuses a blank text or a bad date before calling the backend", async () => {
    expect(await addLogEntry(ID, "2026-12-06", "   ")).toMatchObject({
      problem: "blank",
    });
    expect(await editLogEntry(ID, ENTRY, "06/12/2026", "ok")).toMatchObject({
      problem: "bad-date",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
