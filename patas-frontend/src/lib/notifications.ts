import { personLabel } from "@/lib/username";

// US-32: what happened to my requests (ADR 0035). The backend sends data, not text:
// the sentence is built here from the kind and the names joined at read time.

const KINDS = [
  "request_received",
  "request_accepted",
  "request_declined",
  "message_posted",
  // US-40 and US-41 (ADR 0045)
  "request_withdrawn",
  "request_closed",
  "request_adopted",
  "handover_confirmed",
] as const;

export type NotificationKind = (typeof KINDS)[number];

export type NotificationItem = {
  id: string;
  kind: NotificationKind;
  application_id: string;
  animal_name: string;
  other_name: string;
  other_username: string;
  created_at: string;
  read_at: string | null;
};

export type NotificationInbox = {
  unread_count: number;
  notifications: NotificationItem[];
};

const TEXT_FIELDS = [
  "id",
  "application_id",
  "animal_name",
  "other_name",
  "other_username",
  "created_at",
] as const;

function isKind(value: unknown): value is NotificationKind {
  return (KINDS as readonly unknown[]).includes(value);
}

export function isNotificationItem(value: unknown): value is NotificationItem {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const item = value as Record<string, unknown>;
  return (
    TEXT_FIELDS.every((field) => typeof item[field] === "string") &&
    isKind(item.kind) &&
    (item.read_at === null || typeof item.read_at === "string")
  );
}

export function isUnreadCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

// A kind added to the backend later is left out, so it never blanks the page.
export function parseInbox(value: unknown): NotificationInbox | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const inbox = value as Record<string, unknown>;
  const count = inbox.unread_count;
  if (!isUnreadCount(count) || !Array.isArray(inbox.notifications)) {
    return null;
  }
  return {
    unread_count: count,
    notifications: inbox.notifications.filter(isNotificationItem),
  };
}

export function notificationText(item: NotificationItem): string {
  const other = personLabel(item.other_name, item.other_username);
  const animal = item.animal_name;
  switch (item.kind) {
    case "request_received":
      return `${other} asked to adopt ${animal}.`;
    case "request_accepted":
      return `${other} accepted your request for ${animal}.`;
    case "request_declined":
      return `${other} declined your request for ${animal}.`;
    case "message_posted":
      return `New message from ${other} about ${animal}.`;
    case "request_withdrawn":
      return `${other} withdrew their request for ${animal}.`;
    // Adopted by someone else, unpublished or removed: the same for the applicant.
    case "request_closed":
      return `Your request for ${animal} was closed: ${animal} is no longer available.`;
    // Told to both sides, so it reads the same for the owner and the adopter.
    case "request_adopted":
      return `${animal} was adopted: the handover with ${other} is complete.`;
    case "handover_confirmed":
      return `${other} confirmed the handover of ${animal}. Confirm it too to complete the adoption.`;
  }
}

// Where each kind is acted on: the owner answers on the Received tab, the
// conversation lives on the request page, and the owner's note on a declined request
// is shown in the Sent list. A request that ended, and a handover to confirm (US-41),
// are shown on the request page, which either side can open in any status.
export function notificationHref(item: NotificationItem): string {
  switch (item.kind) {
    case "request_received":
      return "/requests?view=received";
    case "request_accepted":
    case "message_posted":
    case "request_withdrawn":
    case "request_closed":
    case "request_adopted":
    case "handover_confirmed":
      return `/requests/${encodeURIComponent(item.application_id)}`;
    case "request_declined":
      return "/requests";
  }
}

// The header badge: nothing when there is nothing to see, and short when there is a lot.
export function unreadBadge(count: number): string | null {
  if (count <= 0) {
    return null;
  }
  return count > 99 ? "99+" : String(count);
}

export type NotificationsResult =
  | { kind: "ok"; inbox: NotificationInbox }
  | { kind: "unavailable" };

export type OpenResult =
  | { kind: "ok"; notification: NotificationItem }
  | { kind: "not-found" }
  | { kind: "unavailable" };

// US-42: the answer to marking all, or a conversation, read.
export type CountResult =
  | { kind: "ok"; unreadCount: number }
  | { kind: "unavailable" };

export type DeleteResult = "deleted" | "not-found" | "unavailable";
