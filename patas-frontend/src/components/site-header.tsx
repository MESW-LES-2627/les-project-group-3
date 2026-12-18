import Link from "next/link";
import { headers } from "next/headers";
import { Suspense } from "react";

import { auth } from "@/lib/auth";
import { getPlatformAdminStatus } from "@/lib/reports-api";

import { HeaderNav } from "./navigation/header-nav";
import { MyPatasMenu } from "./navigation/my-patas-menu";
import { PublicMenu } from "./navigation/public-menu";
import { NotificationsBell } from "./notifications/notifications-bell";
import { NotificationsLink } from "./notifications/notifications-link";

// Task #175: the logo and what anyone can use (Browse, Matchmaker) on the left; on
// the right the bell and the My Patas menu, which holds everything that is mine.
export async function SiteHeader() {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  const token = session
    ? (await auth.api.getToken({ headers: requestHeaders })).token
    : null;

  return (
    // Above the conversation's side panel (z-40), so the menus open over it.
    <header className="relative z-50 border-b border-line bg-surface">
      <div className="mx-auto flex min-h-[4.5rem] w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-8">
          <Link
            href="/animals"
            className="flex shrink-0 items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest"
          >
            <span
              aria-hidden="true"
              className="grid size-10 place-items-center rounded-xl bg-forest text-lg font-bold text-white"
            >
              P
            </span>
            <span className="text-xl font-bold text-forest">
              Patas<span className="sr-only"> home</span>
            </span>
          </Link>
          <HeaderNav />
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-4">
          {session ? (
            <>
              {/* Only the count waits for the backend, not the rest of the header. */}
              <Suspense fallback={<NotificationsBell initialCount={0} />}>
                <NotificationsLink />
              </Suspense>
              <MyPatasMenu
                name={session.user.name || "there"}
                reportsLink={
                  token ? (
                    <Suspense fallback={null}>
                      <PlatformAdminReportsNavigation token={token} />
                    </Suspense>
                  ) : null
                }
              />
            </>
          ) : (
            <>
              <PublicMenu />
              <Link
                href="/login"
                className="rounded px-2 text-sm font-semibold text-forest transition hover:text-leaf focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest"
              >
                Log in
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-10 items-center justify-center rounded-xl bg-forest px-4 text-sm font-semibold text-white transition hover:bg-leaf focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              >
                Join Patas
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export async function PlatformAdminReportsNavigation({
  token,
}: {
  token: string;
}) {
  let isPlatformAdmin: boolean;
  try {
    isPlatformAdmin = await getPlatformAdminStatus(token);
  } catch (error) {
    console.error(
      "Unable to verify platform admin status for navigation",
      error,
    );
    return null;
  }
  return <ReportsNavigationLink signedIn isPlatformAdmin={isPlatformAdmin} />;
}

export function ReportsNavigationLink({
  signedIn,
  isPlatformAdmin,
}: {
  signedIn: boolean;
  isPlatformAdmin: boolean;
}) {
  if (!signedIn || !isPlatformAdmin) {
    return null;
  }
  return (
    <Link
      href="/admin/reports"
      className="rounded font-semibold text-forest transition hover:text-leaf focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
    >
      Reports
    </Link>
  );
}
