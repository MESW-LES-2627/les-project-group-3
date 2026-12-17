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
  // US-44: moderation outcomes
  "report_resolved",
  "report_dismissed",
  "listing_removed",
  "request_removed",
] as const;

export type NotificationKind = (typeof KINDS)[number];
export type ReportTarget = "listing" | "request" | "conversation";

export type NotificationItem = {
  id: string;
  kind: NotificationKind;
  application_id: string | null;
  animal_id?: string | null;
  report_id?: string | null;
  report_target?: ReportTarget | null;
  animal_name: string | null;
  other_name: string | null;
  other_username: string | null;
  created_at: string;
  read_at: string | null;
};

export type NotificationInbox = {
  unread_count: number;
  notifications: NotificationItem[];
};

function isKind(value: unknown): value is NotificationKind {
  return (KINDS as readonly unknown[]).includes(value);
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === "string";
}

function isOptionalReportTarget(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === "listing" ||
    value === "request" ||
    value === "conversation"
  );
}

export function isNotificationItem(value: unknown): value is NotificationItem {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const item = value as Record<string, unknown>;
  if (
    typeof item.id !== "string" ||
    typeof item.created_at !== "string" ||
    !isKind(item.kind) ||
    (item.read_at !== null && typeof item.read_at !== "string")
  ) {
    return false;
  }
  if (item.kind === "listing_removed") {
    return (
      typeof item.animal_id === "string" && isOptionalString(item.animal_name)
    );
  }
  if (item.kind === "request_removed") {
    return (
      typeof item.application_id === "string" &&
      isOptionalString(item.animal_name)
    );
  }
  if (item.kind === "report_resolved" || item.kind === "report_dismissed") {
    return (
      typeof item.report_id === "string" &&
      isOptionalReportTarget(item.report_target) &&
      isOptionalString(item.animal_name)
    );
  }
  return (
    typeof item.application_id === "string" &&
    typeof item.animal_name === "string" &&
    typeof item.other_name === "string" &&
    typeof item.other_username === "string"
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

function reportSubject(item: NotificationItem): string {
  const animal = item.animal_name;
  switch (item.report_target) {
    case "listing":
      return animal ? `the listing for ${animal}` : "a listing";
    case "request":
      return animal ? `the request for ${animal}` : "a request";
    case "conversation":
      return animal ? `the conversation about ${animal}` : "a conversation";
    default:
      return animal ? `the report about ${animal}` : "your report";
  }
}

export function notificationText(item: NotificationItem): string {
  const other =
    item.other_name && item.other_username
      ? personLabel(item.other_name, item.other_username)
      : "";
  const animal = item.animal_name ?? "";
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
    case "listing_removed":
      return animal
        ? `Your listing for ${animal} was removed by an administrator.`
        : "Your listing was removed by an administrator.";
    case "request_removed":
      return animal
        ? `The adoption request for ${animal} was removed by an administrator.`
        : "An adoption request was removed by an administrator.";
    case "report_resolved":
      return `Your report about ${reportSubject(item)} was resolved: an administrator took action.`;
    case "report_dismissed":
      return `Your report about ${reportSubject(item)} was dismissed: no action was needed.`;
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
    case "request_removed":
      return item.application_id
        ? `/requests/${encodeURIComponent(item.application_id)}`
        : "/requests";
    case "request_declined":
      return "/requests";
    case "listing_removed":
      return item.animal_id
        ? `/animals/${encodeURIComponent(item.animal_id)}`
        : "/animals/mine";
    case "report_resolved":
    case "report_dismissed":
      return "/notifications";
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
