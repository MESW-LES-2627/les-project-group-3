// Server-side only: the calls from the frontend to the backend's notification
// endpoints (US-32). The browser never calls FastAPI directly (ADR 0005): this runs
// on the Next.js server and adds the signed-in user's token.
//
// This file only handles HTTP. Whose notifications these are is the backend's.
import { UUID_PATTERN } from "@/lib/adoption-api";
import { backendUrl } from "@/lib/backend";
import { bearerToken } from "@/lib/matchmaker-api";
import {
  isNotificationItem,
  isUnreadCount,
  parseInbox,
  type CountResult,
  type DeleteResult,
  type NotificationsResult,
  type OpenResult,
} from "@/lib/notifications";

// Never throws on a backend failure: the header and the page show the rest anyway.
export async function getNotifications(): Promise<NotificationsResult> {
  // redirect() throws, so this stays outside the try/catch below.
  const token = await bearerToken();

  try {
    const response = await fetch(`${backendUrl()}/me/notifications`, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      return { kind: "unavailable" };
    }
    const inbox = parseInbox(await response.json());
    return inbox ? { kind: "ok", inbox } : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}

// Marks one of mine read and returns it, so the caller picks where to go from what
// the backend says, not from what the browser sent.
export async function markNotificationRead(id: string): Promise<OpenResult> {
  if (!UUID_PATTERN.test(id)) {
    return { kind: "not-found" };
  }
  const token = await bearerToken();

  try {
    const response = await fetch(
      `${backendUrl()}/me/notifications/${encodeURIComponent(id)}/read`,
      {
        method: "POST",
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    if (response.status === 404) {
      return { kind: "not-found" };
    }
    if (!response.ok) {
      return { kind: "unavailable" };
    }
    const payload: unknown = await response.json();
    return isNotificationItem(payload)
      ? { kind: "ok", notification: payload }
      : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}

// US-42: one POST that answers how many are left unread.
async function postForCount(path: string): Promise<CountResult> {
  const token = await bearerToken();

  try {
    const response = await fetch(`${backendUrl()}${path}`, {
      method: "POST",
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      return { kind: "unavailable" };
    }
    const payload: unknown = await response.json();
    const count =
      typeof payload === "object" && payload !== null
        ? (payload as Record<string, unknown>).unread_count
        : undefined;
    return isUnreadCount(count)
      ? { kind: "ok", unreadCount: count }
      : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}

export function markAllNotificationsRead(): Promise<CountResult> {
  return postForCount("/me/notifications/read");
}

// Used when a conversation is entered (US-42).
export async function markConversationRead(
  applicationId: string,
): Promise<CountResult> {
  if (!UUID_PATTERN.test(applicationId)) {
    return { kind: "unavailable" };
  }
  return postForCount(
    `/applications/${encodeURIComponent(applicationId)}/notifications/read`,
  );
}

export async function deleteNotification(id: string): Promise<DeleteResult> {
  if (!UUID_PATTERN.test(id)) {
    return "not-found";
  }
  const token = await bearerToken();

  try {
    const response = await fetch(
      `${backendUrl()}/me/notifications/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    if (response.status === 404) {
      return "not-found";
    }
    return response.ok ? "deleted" : "unavailable";
  } catch {
    return "unavailable";
  }
}
