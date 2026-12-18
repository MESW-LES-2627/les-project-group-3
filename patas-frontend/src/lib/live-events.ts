// US-21: the live notices each person receives on their own Ably channel, and when
// one becomes a toast. The backend publishes them (services/live.py); they carry ids
// and names only, never the text of a message.
import type { MessageKind } from "@/lib/conversation";
import {
  isNotificationItem,
  isUnreadCount,
  notificationText,
  type NotificationItem,
} from "@/lib/notifications";

// The one channel a person listens to. The backend publishes to the same name, and
// the token route lets a person listen to nothing else.
export function liveChannel(userId: string): string {
  return `user:${userId}`;
}

export type MessagePostedData = {
  application_id: string;
  message_id: string;
  sender_id: string;
  sender_name: string;
  sender_username: string;
  animal_name: string;
  // Text, photo or document: never the text or the file itself.
  kind: MessageKind;
};

export type RequestChangedData = {
  application_id: string;
  status: string;
};

// US-39: a notification just written for me, as my notifications list shows it, and
// how many I now have unread.
export type NotificationCreatedData = {
  notification: NotificationItem;
  unread_count: number;
};

export type LiveEvent =
  | { name: "message.posted"; data: MessagePostedData }
  | { name: "request.changed"; data: RequestChangedData }
  | { name: "notification.created"; data: NotificationCreatedData }
  // Not from the backend: the connection came back, so the page should catch up on
  // whatever it missed while it was away.
  | { name: "reconnected" }
  // Not from the backend either: a toast was opened, so that notification is read.
  | { name: "notification.opened" }
  // Not from the backend either (US-42): a conversation was entered, and the backend
  // answered how many are unread now. askedAt is performance.now() when it was asked.
  | { name: "notifications.counted"; count: number; askedAt: number };

const MESSAGE_POSTED_FIELDS = [
  "application_id",
  "message_id",
  "sender_id",
  "sender_name",
  "sender_username",
  "animal_name",
] as const;

const REQUEST_CHANGED_FIELDS = ["application_id", "status"] as const;

function hasStrings<K extends string>(
  value: unknown,
  fields: readonly K[],
): value is Record<K, string> {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return fields.every((field) => typeof record[field] === "string");
}

function isKind(value: unknown): value is MessageKind {
  return value === "text" || value === "photo" || value === "document";
}

// What arrives from Ably is checked like a backend answer: unknown names and payloads
// with missing fields are dropped.
export function parseLiveEvent(name: string, data: unknown): LiveEvent | null {
  if (name === "message.posted" && hasStrings(data, MESSAGE_POSTED_FIELDS)) {
    const kind: unknown = (data as Record<string, unknown>).kind;
    return isKind(kind) ? { name, data: { ...data, kind } } : null;
  }
  if (name === "request.changed" && hasStrings(data, REQUEST_CHANGED_FIELDS)) {
    return { name, data };
  }
  if (name === "notification.created") {
    return parseNotificationCreated(data);
  }
  return null;
}

// A new one is unread, so the notice does not carry read_at. A kind this page does
// not know yet is dropped, as the notifications list drops it.
function parseNotificationCreated(data: unknown): LiveEvent | null {
  if (typeof data !== "object" || data === null) {
    return null;
  }
  const { unread_count, ...fields } = data as Record<string, unknown>;
  const notification: unknown = { ...fields, read_at: null };
  if (!isNotificationItem(notification) || !isUnreadCount(unread_count)) {
    return null;
  }
  return { name: "notification.created", data: { notification, unread_count } };
}

// The toast opens the notification it is about, as the notifications list does.
export type Toast = { text: string; notificationId: string };

// US-39: every toast comes from a new notification, so whoever acted is never
// toasted, except about an adoption, which both sides are told about (ADR 0045). The
// text is the one the notifications list shows. A message gets none on its own
// conversation's page, where the chat shows it; any other kind still does, since that
// page does not refresh itself.
export function toastFor(event: LiveEvent, pathname: string): Toast | null {
  if (event.name !== "notification.created") {
    return null;
  }
  const { notification } = event.data;
  if (
    notification.kind === "message_posted" &&
    pathname === `/requests/${notification.application_id}`
  ) {
    return null;
  }
  return {
    text: notificationText(notification),
    notificationId: notification.id,
  };
}

// The header's unread count after an event: a new notification, toasted or not,
// brings it; an opened toast takes one off, since the page it leads to can be the one
// already open, and then the header is not drawn again with a new count.
export function unreadCountAfter(count: number, event: LiveEvent): number {
  if (event.name === "notification.created") {
    return event.data.unread_count;
  }
  if (event.name === "notifications.counted") {
    return Math.max(0, event.count);
  }
  if (event.name === "notification.opened") {
    return Math.max(0, count - 1);
  }
  return count;
}
