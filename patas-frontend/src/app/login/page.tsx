import Link from "next/link";
import { Suspense } from "react";

import { AuthPage } from "@/components/auth-page";
import { Loading } from "@/components/ui/loading";
import { RedirectIfAuthenticated } from "@/components/redirect-if-authenticated";
import { Notice } from "@/components/ui/notice";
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
    <Notice tone="ok" role="status">
      Your password has been reset. Log in with your new password.
    </Notice>
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: LoginSearchParams;
}) {
  return (
    <AuthPage title="Log in" species="dog">
      <Suspense fallback={<Loading>Loading…</Loading>}>
        <RedirectIfAuthenticated>
          <ResetBanner searchParams={searchParams} />
          <LoginForm />
          <div className="flex flex-col gap-2">
            <p>
              <Link href="/forgot-password" className="link">
                Forgot your password?
              </Link>
            </p>
            <p>
              <Link href="/confirm-email" className="link">
                Need a new link to confirm your email?
              </Link>
            </p>
            <p>
              New here?{" "}
              <Link href="/register" className="link">
                Create an account
              </Link>
            </p>
          </div>
        </RedirectIfAuthenticated>
      </Suspense>
    </AuthPage>
  );
}
