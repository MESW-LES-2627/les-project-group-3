import { describe, expect, it } from "vitest";

import {
  liveChannel,
  parseLiveEvent,
  toastFor,
  unreadCountAfter,
  type LiveEvent,
} from "@/lib/live-events";

const ANA = "11111111-1111-1111-1111-111111111111";
const REQUEST = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";

const posted = {
  application_id: REQUEST,
  message_id: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  sender_id: "22222222-2222-2222-2222-222222222222",
  sender_name: "Bruno",
  sender_username: "bruno",
  animal_name: "Rex",
  kind: "text",
};

function messageFromBruno(): LiveEvent {
  const event = parseLiveEvent("message.posted", posted);
  if (event === null) {
    throw new Error("a valid notice was refused");
  }
  return event;
}

describe("liveChannel", () => {
  it("is the same name the backend publishes to", () => {
    expect(liveChannel(ANA)).toBe(`user:${ANA}`);
  });
});

describe("parseLiveEvent", () => {
  it("reads a new message notice", () => {
    expect(parseLiveEvent("message.posted", posted)).toEqual({
      name: "message.posted",
      data: posted,
    });
  });

  it("reads a request that changed", () => {
    const data = { application_id: REQUEST, status: "declined" };

    expect(parseLiveEvent("request.changed", data)).toEqual({
      name: "request.changed",
      data,
    });
  });

  it("drops an event it does not know", () => {
    expect(parseLiveEvent("something.else", posted)).toBeNull();
  });

  it("drops a notice with a missing or mistyped field", () => {
    const withoutAnimal: Record<string, unknown> = { ...posted };
    delete withoutAnimal.animal_name;
    expect(parseLiveEvent("message.posted", withoutAnimal)).toBeNull();
    expect(
      parseLiveEvent("message.posted", { ...posted, sender_id: 7 }),
    ).toBeNull();
    expect(
      parseLiveEvent("request.changed", { application_id: REQUEST }),
    ).toBeNull();
    expect(parseLiveEvent("message.posted", null)).toBeNull();
    expect(parseLiveEvent("message.posted", "text")).toBeNull();
  });
});

const NOTIFICATION = "5c4d3e2f-1a0b-4c9d-8e7f-6a5b4c3d2e1f";

const created = {
  id: NOTIFICATION,
  kind: "request_received",
  application_id: REQUEST,
  animal_name: "Rex",
  other_name: "Bruno",
  other_username: "bruno",
  created_at: "2026-12-07T10:00:00Z",
  unread_count: 3,
};

function notice(fields: Record<string, unknown> = {}): LiveEvent {
  const event = parseLiveEvent("notification.created", {
    ...created,
    ...fields,
  });
  if (event === null) {
    throw new Error("a valid notice was refused");
  }
  return event;
}

describe("US-39: a new notification", () => {
  it("reads it as the notifications list shows it, unread, with the count", () => {
    expect(parseLiveEvent("notification.created", created)).toEqual({
      name: "notification.created",
      data: {
        notification: {
          id: NOTIFICATION,
          kind: "request_received",
          application_id: REQUEST,
          animal_name: "Rex",
          other_name: "Bruno",
          other_username: "bruno",
          created_at: "2026-12-07T10:00:00Z",
          read_at: null,
        },
        unread_count: 3,
      },
    });
  });

  it("drops one of a kind it does not know, or with a field missing or wrong", () => {
    const withoutAnimal: Record<string, unknown> = { ...created };
    delete withoutAnimal.animal_name;
    expect(parseLiveEvent("notification.created", withoutAnimal)).toBeNull();
    expect(
      parseLiveEvent("notification.created", {
        ...created,
        kind: "report_closed",
      }),
    ).toBeNull();
    expect(
      parseLiveEvent("notification.created", { ...created, unread_count: "3" }),
    ).toBeNull();
    expect(
      parseLiveEvent("notification.created", { ...created, unread_count: -1 }),
    ).toBeNull();
    expect(parseLiveEvent("notification.created", null)).toBeNull();
  });

  it("US-44: reads a moderation notification and turns it into a toast", () => {
    const event = parseLiveEvent("notification.created", {
      id: NOTIFICATION,
      kind: "listing_removed",
      application_id: null,
      animal_id: "11111111-2222-3333-4444-555555555555",
      report_id: null,
      report_target: null,
      animal_name: "Rex",
      other_name: null,
      other_username: null,
      created_at: "2026-12-17T10:00:00Z",
      unread_count: 1,
    });
    expect(event).not.toBeNull();
    expect(toastFor(event as LiveEvent, "/animals")).toEqual({
      text: "Your listing for Rex was removed by an administrator.",
      notificationId: NOTIFICATION,
    });
  });
});

describe("toastFor", () => {
  it("says what happened, as the notifications list says it, and which one to open", () => {
    expect(toastFor(notice(), "/animals")).toEqual({
      text: "Bruno (@bruno) asked to adopt Rex.",
      notificationId: NOTIFICATION,
    });
    expect(
      toastFor(notice({ kind: "request_accepted" }), "/animals")?.text,
    ).toBe("Bruno (@bruno) accepted your request for Rex.");
  });

  it("shows no message toast on that conversation's page, where the chat shows it", () => {
    const message = notice({ kind: "message_posted" });

    expect(toastFor(message, `/requests/${REQUEST}`)).toBeNull();
    expect(toastFor(message, "/requests/another-id")).not.toBeNull();
  });

  it("still shows an answer on that request's page, which does not refresh itself", () => {
    expect(
      toastFor(notice({ kind: "request_accepted" }), `/requests/${REQUEST}`),
    ).not.toBeNull();
  });

  it("leaves the message notice to the chat, and shows nothing for other events", () => {
    const changed = parseLiveEvent("request.changed", {
      application_id: REQUEST,
      status: "declined",
    });
    expect(toastFor(messageFromBruno(), "/animals")).toBeNull();
    expect(toastFor(changed as LiveEvent, "/animals")).toBeNull();
    expect(toastFor({ name: "reconnected" }, "/animals")).toBeNull();
  });
});

describe("unreadCountAfter", () => {
  it("is the count a new notification brings, even when it shows no toast", () => {
    const message = notice({ kind: "message_posted", unread_count: 4 });

    expect(toastFor(message, `/requests/${REQUEST}`)).toBeNull();
    expect(unreadCountAfter(1, message)).toBe(4);
  });

  it("goes down by one when a toast is opened, since that one is now read", () => {
    // The page it leads to can be the one already open, so the header is not
    // drawn again with a new count.
    expect(unreadCountAfter(2, { name: "notification.opened" })).toBe(1);
    expect(unreadCountAfter(0, { name: "notification.opened" })).toBe(0);
  });

  it("US-42: is the count the backend gave after a conversation was entered", () => {
    expect(unreadCountAfter(5, { name: "notifications.counted", count: 2, askedAt: 0 })).toBe(
      2,
    );
    // Up as well as down: the backend's count is the truth.
    expect(unreadCountAfter(0, { name: "notifications.counted", count: 3, askedAt: 0 })).toBe(
      3,
    );
    expect(unreadCountAfter(1, { name: "notifications.counted", count: -1, askedAt: 0 })).toBe(
      0,
    );
  });

  it("stays as it is for the other events", () => {
    expect(unreadCountAfter(3, messageFromBruno())).toBe(3);
    expect(unreadCountAfter(3, { name: "reconnected" })).toBe(3);
  });
});

describe("US-22: what kind of message arrived", () => {
  it("drops a notice without a known kind", () => {
    const withoutKind: Record<string, unknown> = { ...posted };
    delete withoutKind.kind;
    expect(parseLiveEvent("message.posted", withoutKind)).toBeNull();
    expect(
      parseLiveEvent("message.posted", { ...posted, kind: "video" }),
    ).toBeNull();
  });
});
