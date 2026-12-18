import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Check, Trash2 } from "lucide-react";
import { Suspense } from "react";

import { auth } from "@/lib/auth";
import { notificationText } from "@/lib/notifications";
import { getNotifications } from "@/lib/notifications-api";

import {
  deleteNotificationAction,
  markAllReadAction,
  markReadAction,
  openNotificationAction,
} from "./actions";

export const metadata: Metadata = {
  title: "Notifications | Patas",
};

// Fixed locale and time zone, so the server and the browser print the same text, and
// Portuguese time, so the hour is right in summer too.
const WHEN = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Lisbon",
});

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function NotificationsContent({ searchParams }: Props) {
  const params = await searchParams;

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/login");
  }

  const mine = await getNotifications();
  if (mine.kind === "unavailable") {
    return (
      <p className="text-sm text-muted">
        Your notifications are not available right now, please try again later.
      </p>
    );
  }

  const { notifications, unread_count } = mine.inbox;
  // Set by an action when the backend could not be reached.
  const problem = params.problem === "unavailable" && (
    <p role="status" className="text-sm text-muted">
      We could not do that right now. Please try again.
    </p>
  );
  if (notifications.length === 0) {
    return (
      <>
        {problem}
        <div className="rounded-2xl border border-dashed border-line bg-surface px-6 py-12 text-center">
          <p className="text-lg font-semibold text-forest">Nothing yet</p>
          <p className="mt-2 text-sm text-muted">
            When something happens to your requests, listings, or reports, you
            will see it here.
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      {problem}
      {unread_count > 0 && (
        <form action={markAllReadAction} className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-forest ring-1 ring-line transition hover:ring-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
          >
            <Check aria-hidden="true" className="size-4" />
            Mark all as read
          </button>
        </form>
      )}
      {/* Newest first, in the backend's order. */}
      <ol className="flex flex-col gap-3">
        {notifications.map((item) => {
          const unread = item.read_at === null;
          return (
            <li
              key={item.id}
              className={`flex items-start gap-2 rounded-2xl pr-3 ring-1 transition hover:ring-forest ${
                unread ? "bg-surface ring-forest" : "bg-transparent ring-line"
              }`}
            >
              <form
                action={openNotificationAction.bind(null, item.id)}
                className="min-w-0 flex-1"
              >
                <button
                  type="submit"
                  className="flex w-full items-start gap-3 rounded-2xl px-5 py-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 size-2.5 shrink-0 rounded-full ${
                      unread ? "bg-forest" : "bg-transparent"
                    }`}
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    {unread && <span className="sr-only">Unread: </span>}
                    <span
                      className={`text-base text-ink ${
                        unread ? "font-semibold" : ""
                      }`}
                    >
                      {notificationText(item)}
                    </span>
                    <time
                      dateTime={item.created_at}
                      className="text-sm text-muted"
                    >
                      {WHEN.format(new Date(item.created_at))}
                    </time>
                  </span>
                </button>
              </form>
              {/* US-42: clear it without opening it. */}
              <div className="flex shrink-0 items-center gap-1 pt-3">
                {unread && (
                  <form action={markReadAction.bind(null, item.id)}>
                    <button
                      type="submit"
                      aria-label={`Mark as read: ${notificationText(item)}`}
                      title="Mark as read"
                      className="rounded-full p-2 text-muted transition hover:bg-background hover:text-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                    >
                      <Check aria-hidden="true" className="size-4" />
                    </button>
                  </form>
                )}
                <form action={deleteNotificationAction.bind(null, item.id)}>
                  <button
                    type="submit"
                    aria-label={`Delete: ${notificationText(item)}`}
                    title="Delete"
                    className="rounded-full p-2 text-muted transition hover:bg-background hover:text-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </button>
                </form>
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

// The list is request-time data and is rendered on the server inside Suspense.
export default function NotificationsPage({ searchParams }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6 sm:py-14">
      <div className="border-b border-line pb-8">
        <h1 className="text-4xl font-semibold text-forest sm:text-5xl">
          Notifications
        </h1>
        <p className="mt-3 max-w-xl text-base leading-7 text-muted">
          What happened to your requests, listings, and reports, newest first.
        </p>
      </div>

      <Suspense
        fallback={
          <p className="text-sm text-muted">Loading your notifications…</p>
        }
      >
        <NotificationsContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
