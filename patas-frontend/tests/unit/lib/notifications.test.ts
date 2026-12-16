import { describe, expect, it } from "vitest";

import {
  isNotificationItem,
  notificationHref,
  notificationText,
  parseInbox,
  unreadBadge,
  type NotificationItem,
  type NotificationKind,
} from "@/lib/notifications";

const REQUEST = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";

function item(
  kind: NotificationKind,
  overrides: Partial<NotificationItem> = {},
): NotificationItem {
  return {
    id: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
    kind,
    application_id: REQUEST,
    animal_name: "Rex",
    other_name: "Bruno",
    other_username: "bruno",
    created_at: "2026-11-30T10:00:00Z",
    read_at: null,
    ...overrides,
  };
}

describe("isNotificationItem", () => {
  it("accepts an unread and a read notification", () => {
    expect(isNotificationItem(item("request_received"))).toBe(true);
    expect(
      isNotificationItem(
        item("message_posted", { read_at: "2026-11-30T11:00:00Z" }),
      ),
    ).toBe(true);
  });

  it.each([
    "request_withdrawn",
    "request_closed",
    "request_adopted",
    "handover_confirmed",
  ] as const)("accepts the US-40/US-41 kind %s", (kind) => {
    expect(isNotificationItem(item(kind))).toBe(true);
  });

  it("rejects anything else", () => {
    expect(isNotificationItem(null)).toBe(false);
    expect(isNotificationItem("request_received")).toBe(false);
    const base = item("request_received");
    expect(isNotificationItem({ ...base, animal_name: 3 })).toBe(false);
    expect(isNotificationItem({ ...base, kind: "report_closed" })).toBe(false);
    expect(isNotificationItem({ ...base, read_at: 0 })).toBe(false);
    const withoutReadAt: Partial<NotificationItem> = item("request_received");
    delete withoutReadAt.read_at;
    expect(isNotificationItem(withoutReadAt)).toBe(false);
  });
});

describe("parseInbox", () => {
  it("reads the backend's inbox", () => {
    const inbox = {
      unread_count: 2,
      notifications: [item("request_received"), item("message_posted")],
    };

    expect(parseInbox(inbox)).toEqual(inbox);
  });

  it("leaves out a kind it does not know, so the rest still shows", () => {
    const known = item("request_accepted");

    expect(
      parseInbox({
        unread_count: 2,
        notifications: [{ ...known, kind: "report_closed" }, known],
      }),
    ).toEqual({ unread_count: 2, notifications: [known] });
  });

  it("rejects an inbox without a usable count or list", () => {
    expect(parseInbox(null)).toBeNull();
    expect(parseInbox([])).toBeNull();
    expect(parseInbox({ notifications: [] })).toBeNull();
    expect(parseInbox({ unread_count: -1, notifications: [] })).toBeNull();
    expect(parseInbox({ unread_count: 1.5, notifications: [] })).toBeNull();
    expect(parseInbox({ unread_count: "1", notifications: [] })).toBeNull();
    expect(parseInbox({ unread_count: 0, notifications: {} })).toBeNull();
  });

  it("accepts an empty inbox", () => {
    expect(parseInbox({ unread_count: 0, notifications: [] })).toEqual({
      unread_count: 0,
      notifications: [],
    });
  });
});

describe("notificationText", () => {
  it.each([
    ["request_received", "Bruno (@bruno) asked to adopt Rex."],
    ["request_accepted", "Bruno (@bruno) accepted your request for Rex."],
    ["request_declined", "Bruno (@bruno) declined your request for Rex."],
    ["message_posted", "New message from Bruno (@bruno) about Rex."],
    ["request_withdrawn", "Bruno (@bruno) withdrew their request for Rex."],
    [
      "request_closed",
      "Your request for Rex was closed: Rex is no longer available.",
    ],
    [
      "request_adopted",
      "Rex was adopted: the handover with Bruno (@bruno) is complete.",
    ],
    [
      "handover_confirmed",
      "Bruno (@bruno) confirmed the handover of Rex. Confirm it too to complete the adoption.",
    ],
  ] as const)("says what a %s notification is about", (kind, text) => {
    expect(notificationText(item(kind))).toBe(text);
  });
});

describe("notificationHref", () => {
  it("takes the owner to the Received tab to answer a new request", () => {
    expect(notificationHref(item("request_received"))).toBe(
      "/requests?view=received",
    );
  });

  it.each(["request_accepted", "message_posted"] as const)(
    "takes a %s notification to the conversation",
    (kind) => {
      expect(notificationHref(item(kind))).toBe(`/requests/${REQUEST}`);
    },
  );

  it.each([
    "request_withdrawn",
    "request_closed",
    "request_adopted",
    "handover_confirmed",
  ] as const)(
    "takes a %s notification to the request page, where it can be seen or confirmed",
    (kind) => {
      expect(notificationHref(item(kind))).toBe(`/requests/${REQUEST}`);
    },
  );

  it("takes a declined request to the Sent list, which shows the owner's note", () => {
    expect(notificationHref(item("request_declined"))).toBe("/requests");
  });

  it("encodes the request id into the path", () => {
    expect(
      notificationHref(item("request_accepted", { application_id: "a/b?c" })),
    ).toBe("/requests/a%2Fb%3Fc");
  });
});

describe("unreadBadge", () => {
  it("shows nothing when nothing is unread", () => {
    expect(unreadBadge(0)).toBeNull();
    expect(unreadBadge(-1)).toBeNull();
  });

  it("shows the count up to 99, then 99+", () => {
    expect(unreadBadge(1)).toBe("1");
    expect(unreadBadge(99)).toBe("99");
    expect(unreadBadge(100)).toBe("99+");
  });
});
