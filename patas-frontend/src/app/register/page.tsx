import Link from "next/link";
import { Suspense } from "react";

import { AuthPage } from "@/components/auth-page";
import { Loading } from "@/components/ui/loading";
import { RedirectIfAuthenticated } from "@/components/redirect-if-authenticated";
import { RegisterForm } from "./register-form";

export default function RegisterPage() {
  return (
    <AuthPage title="Create your account" species="rabbit">
      <Suspense fallback={<Loading>Loading…</Loading>}>
        <RedirectIfAuthenticated>
          <RegisterForm />
          <p>
            Already registered?{" "}
            <Link href="/login" className="link">
              Log in
            </Link>
          </p>
        </RedirectIfAuthenticated>
      </Suspense>
    </AuthPage>
  );
}
