import Link from "next/link";
import { Suspense } from "react";

import { AuthPage } from "@/components/auth-page";
import { Loading } from "@/components/ui/loading";
import { Notice } from "@/components/ui/notice";
import { parseResetSearchParams } from "@/lib/password-reset";
import { ResetPasswordForm } from "./reset-password-form";

type ResetSearchParams = Promise<{
  token?: string | string[];
  error?: string | string[];
}>;

async function ResetPasswordContent({
  searchParams,
}: {
  searchParams: ResetSearchParams;
}) {
  const parsed = parseResetSearchParams(await searchParams);

  if (parsed.status === "invalid") {
    return (
      <div className="flex flex-col gap-4">
        <Notice tone="danger" role="alert">
          {parsed.message}
        </Notice>
        <p>
          <Link href="/forgot-password" className="link">
            Request a new reset link
          </Link>
        </p>
      </div>
    );
  }

  return <ResetPasswordForm token={parsed.token} />;
}

export default function ResetPasswordPage({
  searchParams,
}: {
  searchParams: ResetSearchParams;
}) {
  return (
    <AuthPage title="Choose a new password" species="cat">
      <Suspense fallback={<Loading>Loading…</Loading>}>
        <ResetPasswordContent searchParams={searchParams} />
      </Suspense>
    </AuthPage>
  );
}
