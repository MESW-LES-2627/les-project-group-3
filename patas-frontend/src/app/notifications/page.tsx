import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Check, Trash2 } from "lucide-react";
import { Suspense } from "react";

import { buttonClass } from "@/components/ui/button-class";
import { EmptyState } from "@/components/ui/empty-state";
import { Loading } from "@/components/ui/loading";
import { Notice } from "@/components/ui/notice";
import { PageBand, PageBody } from "@/components/ui/page-band";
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
      <Notice tone="warn">
        Your notifications are not available right now, please try again later.
      </Notice>
    );
  }

  const { notifications, unread_count } = mine.inbox;
  // Set by an action when the backend could not be reached.
  const problem = params.problem === "unavailable" && (
    <Notice tone="warn" role="status" className="mb-5">
      We could not do that right now. Please try again.
    </Notice>
  );
  if (notifications.length === 0) {
    return (
      <>
        {problem}
        <EmptyState title="Nothing yet" species="rabbit">
          <p>
            When something happens to your requests, listings, or reports, you
            will see it here.
          </p>
        </EmptyState>
      </>
    );
  }

  return (
    <>
      {problem}
      {unread_count > 0 && (
        <form action={markAllReadAction} className="mb-4 flex justify-end">
          <button
            type="submit"
            className={buttonClass("secondary", "sm")}
          >
            <Check aria-hidden="true" className="size-4" />
            Mark all as read
          </button>
        </form>
      )}
      {/* Newest first, in the backend's order. */}
      <ol className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
        {notifications.map((item) => {
          const unread = item.read_at === null;
          return (
            <li
              key={item.id}
              className={`flex items-start gap-1 pr-2 transition-colors sm:pr-3 ${
                unread ? "bg-sky" : "hover:bg-porcelain"
              }`}
            >
              <form
                action={openNotificationAction.bind(null, item.id)}
                className="min-w-0 flex-1"
              >
                <button
                  type="submit"
                  className="flex w-full items-start gap-3 rounded-lg px-4 py-4 text-left focus-visible:-outline-offset-4 sm:px-5"
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 size-3 shrink-0 rounded-full ${
                      unread ? "bg-cobalt" : "bg-transparent"
                    }`}
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    {unread && <span className="sr-only">Unread: </span>}
                    <span
                      className={unread ? "font-bold leading-snug" : "leading-snug"}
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
                      className="grid size-10 place-items-center rounded-lg text-muted transition-colors hover:bg-white hover:text-cobalt"
                    >
                      <Check aria-hidden="true" className="size-5" />
                    </button>
                  </form>
                )}
                <form action={deleteNotificationAction.bind(null, item.id)}>
                  <button
                    type="submit"
                    aria-label={`Delete: ${notificationText(item)}`}
                    title="Delete"
                    className="grid size-10 place-items-center rounded-lg text-muted transition-colors hover:bg-white hover:text-cobalt"
                  >
                    <Trash2 aria-hidden="true" className="size-5" />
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
    <main className="flex flex-1 flex-col">
      <PageBand title="Notifications" peek="dog">
        <p>What happened to your requests, listings, and reports, newest first.</p>
      </PageBand>
      <PageBody width="reading">
        <Suspense fallback={<Loading>Loading your notifications…</Loading>}>
          <NotificationsContent searchParams={searchParams} />
        </Suspense>
      </PageBody>
    </main>
  );
}
