"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { liveBus } from "@/lib/live-bus";
import { unreadCountFrom } from "@/lib/live-events";
import { unreadBadge } from "@/lib/notifications";
import { fetchUnreadCount } from "@/lib/unread-count";

type Props = { initialCount: number };

// US-32: the header's way in, with how many are unread. It starts from the count the
// server drew, and asks again whenever the page changes, since the layout it lives in
// is kept on a client-side navigation. US-39: a new notification brings the count
// with it, and after the live connection comes back it asks again for what it missed.
export function NotificationsBell({ initialCount }: Props) {
  const [count, setCount] = useState(initialCount);
  const pathname = usePathname();
  const countedFor = useRef(pathname);

  useEffect(() => {
    if (countedFor.current === pathname) {
      return;
    }
    countedFor.current = pathname;
    // An answer that arrives after the next page change is stale.
    let current = true;
    void fetchUnreadCount().then((fresh) => {
      if (current && fresh !== null) {
        setCount(fresh);
      }
    });
    return () => {
      current = false;
    };
  }, [pathname]);

  useEffect(
    () =>
      liveBus.subscribe((event) => {
        if (event.name === "reconnected") {
          void fetchUnreadCount().then((fresh) => {
            if (fresh !== null) {
              setCount(fresh);
            }
          });
          return;
        }
        const fresh = unreadCountFrom(event);
        if (fresh !== null) {
          setCount(fresh);
        }
      }),
    [],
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
