import Link from "next/link";
import { Suspense } from "react";

import { AuthPage } from "@/components/auth-page";
import { Loading } from "@/components/ui/loading";
import { RedirectIfAuthenticated } from "@/components/redirect-if-authenticated";
import { ForgotPasswordForm } from "./forgot-password-form";

export default function ForgotPasswordPage() {
  return (
    <AuthPage title="Reset your password" species="cat">
      <Suspense fallback={<Loading>Loading…</Loading>}>
        <RedirectIfAuthenticated>
          <p className="text-muted">
            Enter your email address and we will send you a link to set a new
            password.
          </p>
          <ForgotPasswordForm />
          <p>
            Remembered it?{" "}
            <Link href="/login" className="link">
              Back to log in
            </Link>
          </p>
        </RedirectIfAuthenticated>
      </Suspense>
    </AuthPage>
  );
}
