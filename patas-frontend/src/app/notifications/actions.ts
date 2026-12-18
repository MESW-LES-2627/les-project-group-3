"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { notificationHref } from "@/lib/notifications";
import {
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/notifications-api";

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

// US-42: the list's own actions stay on the list. The header's count is in the
// layout. Not found means the list was stale, so it is only shown again.
function backToList(outcome: "ok" | "not-found" | "unavailable"): never {
  revalidatePath("/", "layout");
  redirect(
    outcome === "unavailable"
      ? "/notifications?problem=unavailable"
      : "/notifications",
  );
}

export async function markReadAction(notificationId: unknown): Promise<void> {
  if (typeof notificationId !== "string") {
    backToList("not-found");
  }
  backToList((await markNotificationRead(notificationId)).kind);
}

export async function markAllReadAction(): Promise<void> {
  backToList((await markAllNotificationsRead()).kind);
}

export async function deleteNotificationAction(
  notificationId: unknown,
): Promise<void> {
  if (typeof notificationId !== "string") {
    backToList("not-found");
  }
  const outcome = await deleteNotification(notificationId);
  backToList(outcome === "deleted" ? "ok" : outcome);
}
