import Link from "next/link";
import { headers } from "next/headers";
import { Suspense } from "react";

import { auth } from "@/lib/auth";
import { getPlatformAdminStatus } from "@/lib/reports-api";

import { LogoutButton } from "./logout-button";
import { NotificationsBell } from "./notifications/notifications-bell";
import { NotificationsLink } from "./notifications/notifications-link";

export async function SiteHeader() {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  let isPlatformAdmin = false;
  if (session) {
    const { token } = await auth.api.getToken({ headers: requestHeaders });
    isPlatformAdmin = await getPlatformAdminStatus(token);
  }

  return (
    <header className="border-b border-line bg-surface">
      {/* Wraps onto a second line when the links do not fit, instead of scrolling sideways. */}
      <div className="mx-auto flex min-h-[4.5rem] w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3 sm:px-6">
        <Link
          href="/animals"
          aria-label="Patas home"
          className="flex shrink-0 items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest"
        >
          <span className="grid size-10 place-items-center rounded-xl bg-forest text-lg font-bold text-white">
            P
          </span>
          <span className="text-xl font-bold text-forest">Patas</span>
        </Link>

        <nav aria-label="Main navigation" className="hidden sm:flex sm:items-center sm:gap-6">
          <Link
            href="/animals"
            className="text-sm font-medium text-muted transition hover:text-forest"
          >
            Browse animals
          </Link>
          {session && (
            <>
              <Link
                href="/animals/mine"
                className="text-sm font-medium text-muted transition hover:text-forest"
              >
                My animals
              </Link>
              <Link
                href="/requests"
                className="text-sm font-medium text-muted transition hover:text-forest"
              >
                Requests
              </Link>
              <Link
                href="/profile"
                className="text-sm font-medium text-muted transition hover:text-forest"
              >
                Profile
              </Link>
              <ReportsNavigationLink
                signedIn
                isPlatformAdmin={isPlatformAdmin}
              />
            </>
          )}

        </nav>

        <div className="flex shrink-0 items-center gap-3 sm:gap-5">
          {session ? (
            <>
              {/* Only the count waits for the backend, not the rest of the header. */}
              <Suspense fallback={<NotificationsBell initialCount={0} />}>
                <NotificationsLink />
              </Suspense>
              <Link
                href="/matchmaker"
                className="rounded text-sm font-semibold text-forest transition hover:text-leaf focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest"
              >
                Matchmaker
              </Link>
              <span className="hidden max-w-40 truncate text-sm text-muted md:block">
                {session.user.name ? `Hello, ${session.user.name}` : "Welcome back"}
              </span>
              <LogoutButton />
            </>
          ) : (
            <>
              {/* Hidden on phones, where three items overflow the row; every animal page links to the quiz. */}
              <Link
                href="/matchmaker"
                className="hidden rounded text-sm font-semibold text-forest transition hover:text-leaf focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest sm:inline"
              >
                Matchmaker
              </Link>
              <Link
                href="/login"
                className="text-sm font-semibold text-forest transition hover:text-leaf"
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
      className="text-sm font-medium text-muted transition hover:text-forest"
    >
      Reports
    </Link>
  );
}