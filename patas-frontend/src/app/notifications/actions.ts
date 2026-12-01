"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { notificationHref } from "@/lib/notifications";
import { markNotificationRead } from "@/lib/notifications-api";

// US-32: opening a notification marks it read and goes to where it can be acted on.
// A public endpoint like the others: the argument is checked again here, and the
// backend is the judge of whose notification it is. redirect() throws, so it is the
// last call of each branch.
export async function openNotificationAction(
  notificationId: unknown,
): Promise<void> {
  if (typeof notificationId !== "string") {
    redirect("/notifications");
  }
  const outcome = await markNotificationRead(notificationId);
  // The header's unread count is part of the layout.
  revalidatePath("/", "layout");
  if (outcome.kind === "ok") {
    redirect(notificationHref(outcome.notification));
  }
  // Not found: the list was stale, so show it again as it is now.
  redirect(
    outcome.kind === "not-found"
      ? "/notifications"
      : "/notifications?problem=unavailable",
  );
}
