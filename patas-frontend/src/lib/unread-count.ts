// US-32: the header's unread count, asked for again in the browser when the page
// changes. The root layout is kept on a client-side navigation, so the count drawn
// with it would otherwise stay as it was on the last full load.
import { isUnreadCount } from "@/lib/notifications";

export const UNREAD_COUNT_PATH = "/api/notifications/unread-count";

// null when it could not be read: the header keeps the count it has.
export async function fetchUnreadCount(): Promise<number | null> {
  try {
    const response = await fetch(UNREAD_COUNT_PATH, { cache: "no-store" });
    if (!response.ok) {
      return null;
    }
    const payload: unknown = await response.json();
    if (typeof payload !== "object" || payload === null) {
      return null;
    }
    const count = (payload as Record<string, unknown>).unread_count;
    return isUnreadCount(count) ? count : null;
  } catch {
    return null;
  }
}
