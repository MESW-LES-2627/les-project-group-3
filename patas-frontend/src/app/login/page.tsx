import Link from "next/link";
import { Suspense } from "react";

import { RedirectIfAuthenticated } from "@/components/redirect-if-authenticated";
import { LoginForm } from "./login-form";

type LoginSearchParams = Promise<{ reset?: string | string[] }>;

async function ResetBanner({
  searchParams,
}: {
  searchParams: LoginSearchParams;
}) {
  const { reset } = await searchParams;
  if (reset !== "success") {
    return null;
  }
  return (
    <p
      role="status"
      className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
    >
      Your password has been reset. Log in with your new password.
    </p>
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: LoginSearchParams;
}) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-16">
      <Suspense fallback={<p>Loading…</p>}>
        <RedirectIfAuthenticated>
          <h1 className="text-2xl font-semibold">Log in</h1>
          <ResetBanner searchParams={searchParams} />
          <LoginForm />
          <div className="flex flex-col gap-2 text-sm">
            <p>
              <Link href="/forgot-password" className="underline">
                Forgot your password?
              </Link>
            </p>
            <p>
              <Link href="/confirm-email" className="underline">
                Need a new link to confirm your email?
              </Link>
            </p>
            <p>
              New here?{" "}
              <Link href="/register" className="underline">
                Create an account
              </Link>
            </p>
          </div>
        </RedirectIfAuthenticated>
      </Suspense>
    </main>
  );
}
