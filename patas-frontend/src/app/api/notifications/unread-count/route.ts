import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { getNotifications } from "@/lib/notifications-api";

// US-32: the header asks here for the unread count when the page changes. Only the
// caller's own: the backend reads whose they are from the token.
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  const mine = await getNotifications();
  if (mine.kind !== "ok") {
    return NextResponse.json(
      { error: "Notifications are unavailable" },
      { status: 503 },
    );
  }
  return NextResponse.json({ unread_count: mine.inbox.unread_count });
}
