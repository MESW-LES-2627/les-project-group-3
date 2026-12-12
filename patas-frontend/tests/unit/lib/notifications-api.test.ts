import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Only the sign-in boundary and the network are replaced: how each backend answer
// becomes something the header and the page can show is the code under test.
vi.mock("@/lib/matchmaker-api", () => ({
  bearerToken: vi.fn(async () => "test-token"),
}));

import {
  deleteNotification,
  getNotifications,
  markAllNotificationsRead,
  markConversationRead,
  markNotificationRead,
} from "@/lib/notifications-api";

const ID = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const fetchMock = vi.fn<typeof fetch>();

const notification = {
  id: ID,
  kind: "request_accepted",
  application_id: "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e",
  animal_name: "Rex",
  other_name: "Ana",
  other_username: "ana",
  created_at: "2026-11-30T10:00:00Z",
  read_at: null,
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

describe("getNotifications", () => {
  it("reads the signed-in person's inbox with their token", async () => {
    const inbox = { unread_count: 1, notifications: [notification] };
    answer(200, inbox);

    const result = await getNotifications();

    expect(result).toEqual({ kind: "ok", inbox });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/me\/notifications$/);
    expect(init?.cache).toBe("no-store");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
  });

  it("is unavailable when the backend fails or answers something unexpected", async () => {
    answer(500);
    expect(await getNotifications()).toEqual({ kind: "unavailable" });

    // A failed status is never read as data, even with a well-formed body.
    answer(503, { unread_count: 0, notifications: [] });
    expect(await getNotifications()).toEqual({ kind: "unavailable" });

    answer(200, { notifications: [] });
    expect(await getNotifications()).toEqual({ kind: "unavailable" });

    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect(await getNotifications()).toEqual({ kind: "unavailable" });
  });
});

describe("markNotificationRead", () => {
  it("marks it read and returns it as the backend has it now", async () => {
    const read = { ...notification, read_at: "2026-11-30T11:00:00Z" };
    answer(200, read);

    const result = await markNotificationRead(ID);

    expect(result).toEqual({ kind: "ok", notification: read });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(new RegExp(`/me/notifications/${ID}/read$`));
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
  });

  it("says there is none when the backend answers 404", async () => {
    answer(404);

    expect(await markNotificationRead(ID)).toEqual({ kind: "not-found" });
  });

  it("does not call the backend for something that is not a notification id", async () => {
    expect(await markNotificationRead("../../oops")).toEqual({
      kind: "not-found",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is unavailable when the backend fails or answers something unexpected", async () => {
    answer(500);
    expect(await markNotificationRead(ID)).toEqual({ kind: "unavailable" });

    answer(503, notification);
    expect(await markNotificationRead(ID)).toEqual({ kind: "unavailable" });

    answer(200, { ...notification, kind: "something_else" });
    expect(await markNotificationRead(ID)).toEqual({ kind: "unavailable" });

    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect(await markNotificationRead(ID)).toEqual({ kind: "unavailable" });
  });
});

describe("US-42: markAllNotificationsRead", () => {
  it("marks all of mine read and returns the count the backend has now", async () => {
    answer(200, { unread_count: 0 });

    const result = await markAllNotificationsRead();

    expect(result).toEqual({ kind: "ok", unreadCount: 0 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/me\/notifications\/read$/);
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
  });

  it("is unavailable when the backend fails or answers something unexpected", async () => {
    answer(500);
    expect(await markAllNotificationsRead()).toEqual({ kind: "unavailable" });
    answer(200, { unread_count: -1 });
    expect(await markAllNotificationsRead()).toEqual({ kind: "unavailable" });
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await markAllNotificationsRead()).toEqual({ kind: "unavailable" });
  });
});

describe("US-42: deleteNotification", () => {
  it("deletes one of mine", async () => {
    answer(204);

    expect(await deleteNotification(ID)).toBe("deleted");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(new RegExp(`/me/notifications/${ID}$`));
    expect(init?.method).toBe("DELETE");
  });

  it("says there is none when the backend answers 404", async () => {
    answer(404);
    expect(await deleteNotification(ID)).toBe("not-found");
  });

  it("does not call the backend for something that is not a notification id", async () => {
    expect(await deleteNotification("../me")).toBe("not-found");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is unavailable when the backend fails", async () => {
    answer(500);
    expect(await deleteNotification(ID)).toBe("unavailable");
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await deleteNotification(ID)).toBe("unavailable");
  });
});

describe("US-42: markConversationRead", () => {
  const REQUEST = notification.application_id;

  it("reads the conversation's message notification and returns the count", async () => {
    answer(200, { unread_count: 2 });

    expect(await markConversationRead(REQUEST)).toEqual({
      kind: "ok",
      unreadCount: 2,
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(
      new RegExp(`/applications/${REQUEST}/notifications/read$`),
    );
    expect(init?.method).toBe("POST");
  });

  it("does not call the backend for something that is not a request id", async () => {
    expect(await markConversationRead("x/../y")).toEqual({ kind: "unavailable" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is unavailable when the backend fails or answers something unexpected", async () => {
    answer(500);
    expect(await markConversationRead(REQUEST)).toEqual({ kind: "unavailable" });
    answer(200, {});
    expect(await markConversationRead(REQUEST)).toEqual({ kind: "unavailable" });
  });
});
