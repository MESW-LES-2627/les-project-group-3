import Link from "next/link";
import { Suspense } from "react";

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
        <p role="alert" className="text-sm text-red-700">
          {parsed.message}
        </p>
        <p className="text-sm">
          <Link href="/forgot-password" className="underline">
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
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-16">
      <h1 className="text-2xl font-semibold">Choose a new password</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <ResetPasswordContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
