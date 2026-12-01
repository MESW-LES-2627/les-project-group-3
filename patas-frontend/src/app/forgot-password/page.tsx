import Link from "next/link";
import { Suspense } from "react";

import { RedirectIfAuthenticated } from "@/components/redirect-if-authenticated";
import { ForgotPasswordForm } from "./forgot-password-form";

export default function ForgotPasswordPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-16">
      <Suspense fallback={<p>Loading…</p>}>
        <RedirectIfAuthenticated>
          <h1 className="text-2xl font-semibold">Reset your password</h1>
          <p className="text-sm text-neutral-700">
            Enter your email address and we will send you a link to set a new
            password.
          </p>
          <ForgotPasswordForm />
          <p className="text-sm">
            Remembered it?{" "}
            <Link href="/login" className="underline">
              Back to log in
            </Link>
          </p>
        </RedirectIfAuthenticated>
      </Suspense>
    </main>
  );
}
