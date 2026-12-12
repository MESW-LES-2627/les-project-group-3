"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { liveBus } from "@/lib/live-bus";
import { unreadCountAfter } from "@/lib/live-events";
import { unreadBadge } from "@/lib/notifications";
import { fetchUnreadCount } from "@/lib/unread-count";

type Props = { initialCount: number };

// US-32: the header's way in, with how many are unread. It starts from the count the
// server drew, and asks again whenever the page changes, since the layout it lives in
// is kept on a client-side navigation. US-39: a new notification brings the count
// with it, and after the live connection comes back it asks again for what it missed.
// US-42: entering a conversation tells it the count the backend has after reading it.
export function NotificationsBell({ initialCount }: Props) {
  const [count, setCount] = useState(initialCount);
  const pathname = usePathname();
  const countedFor = useRef(pathname);
  // US-42: a count asked for before the backend told us a newer one is stale.
  const countedAt = useRef(0);
  // US-42: when a live notice came while a conversation's count was being asked for,
  // which one the database saw first is unknown, so the bell asks for the count again.
  const liveAt = useRef(0);

  // Asks the backend for the count; the answer is dropped when a newer count came in
  // meanwhile, or when the caller no longer wants it.
  const askAgain = useCallback((stillWanted: () => boolean = () => true) => {
    const asked = countedAt.current;
    void fetchUnreadCount().then((fresh) => {
      if (stillWanted() && fresh !== null && asked === countedAt.current) {
        setCount(fresh);
      }
    });
  }, []);

  useEffect(() => {
    if (countedFor.current === pathname) {
      return;
    }
    countedFor.current = pathname;
    // An answer that arrives after the next page change is stale.
    let current = true;
    askAgain(() => current);
    return () => {
      current = false;
    };
  }, [pathname, askAgain]);

  useEffect(
    () =>
      liveBus.subscribe((event) => {
        if (event.name === "reconnected") {
          askAgain();
          return;
        }
        if (event.name === "notification.created") {
          liveAt.current = performance.now();
        }
        if (event.name === "notifications.counted") {
          countedAt.current += 1;
          if (event.askedAt < liveAt.current) {
            askAgain();
            return;
          }
        }
        setCount((current) => unreadCountAfter(current, event));
      }),
    [askAgain],
  );

  const badge = unreadBadge(count);

  return (
    <Link
      href="/notifications"
      aria-label={badge ? `Notifications, ${count} unread` : undefined}
      className="inline-flex items-center gap-1.5 rounded text-sm font-semibold text-forest transition hover:text-leaf focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest"
    >
      <Bell aria-hidden="true" className="size-4" />
      <span className="sr-only sm:not-sr-only">Notifications</span>
      {badge && (
        <span
          aria-hidden="true"
          className="rounded-full bg-forest px-1.5 py-0.5 text-xs leading-none font-semibold text-white"
        >
          {badge}
        </span>
      )}
    </Link>
  );
}
