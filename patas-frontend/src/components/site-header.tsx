import Link from "next/link";
import { headers } from "next/headers";
import { Suspense } from "react";

import { Logo } from "@/components/brand/logo";
import { buttonClass } from "@/components/ui/button-class";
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
    <header className="enamel relative z-50">
      <div className="mx-auto flex min-h-[4.5rem] w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6 lg:gap-10">
          <Link href="/" className="shrink-0 rounded-lg">
            <Logo />
            <span className="sr-only"> home</span>
          </Link>
          <HeaderNav />
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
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
                className="inline-flex min-h-10 items-center rounded-lg px-2 font-bold hover:underline hover:underline-offset-4 sm:px-3"
              >
                Log in
              </Link>
              <Link
                href="/register"
                className={`max-[399px]:hidden ${buttonClass("accent", "sm")}`}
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
      className={buttonClass("quiet", "sm")}
    >
      Reports
    </Link>
  );
}
