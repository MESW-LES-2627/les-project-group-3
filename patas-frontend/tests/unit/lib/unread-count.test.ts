import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fetchUnreadCount, UNREAD_COUNT_PATH } from "@/lib/unread-count";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchUnreadCount", () => {
  it("asks this app's own route afresh and reads the count", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ unread_count: 3 }));

    expect(await fetchUnreadCount()).toBe(3);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(UNREAD_COUNT_PATH);
    expect(init?.cache).toBe("no-store");
  });

  it("reads zero as a count, so the badge can go away", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ unread_count: 0 }));

    expect(await fetchUnreadCount()).toBe(0);
  });

  it.each([
    ["signed out", Response.json({ error: "Not signed in" }, { status: 401 })],
    ["backend down", Response.json({ error: "x" }, { status: 503 })],
    ["not an object", Response.json([3])],
    ["null", Response.json(null)],
    ["no count", Response.json({})],
    ["a negative count", Response.json({ unread_count: -1 })],
    ["a fraction", Response.json({ unread_count: 1.5 })],
    ["a string", Response.json({ unread_count: "2" })],
    ["not JSON", new Response("<html>", { status: 200 })],
  ])("gives null when %s, so the header keeps its count", async (_, response) => {
    fetchMock.mockResolvedValueOnce(response);

    expect(await fetchUnreadCount()).toBeNull();
  });

  it("gives null when the request fails", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));

    expect(await fetchUnreadCount()).toBeNull();
  });
});
