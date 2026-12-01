import { getNotifications } from "@/lib/notifications-api";

import { NotificationsBell } from "./notifications-bell";

// US-32: the unread count drawn on the server with the page. When the backend is
// down the link stays, without a count.
export async function NotificationsLink() {
  const mine = await getNotifications();
  const count = mine.kind === "ok" ? mine.inbox.unread_count : 0;
  // A header drawn again after an action starts the bell over from the new count.
  return <NotificationsBell key={count} initialCount={count} />;
}
