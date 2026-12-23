"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { claimChosenUsername } from "@/app/confirm-email/actions";
import { ChosenUsernameNotice } from "@/components/chosen-username-notice";
import { buttonClass } from "@/components/ui/button-class";
import { Notice } from "@/components/ui/notice";
import { authClient } from "@/lib/auth-client";
import type { ClaimResult } from "@/lib/chosen-username";
import { signInErrorMessage } from "@/lib/email-verification";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [claimFailed, setClaimFailed] = useState<ClaimResult | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const form = new FormData(event.currentTarget);
    const { error } = await authClient.signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    if (error) {
      setPending(false);
      // An unconfirmed address is refused, and Better Auth sends a new link (US-45).
      setError(signInErrorMessage(error));
      return;
    }
    // A username chosen at sign-up may still be waiting, when the confirmation link
    // was opened elsewhere (US-45).
    const claim = await claimChosenUsername();
    setPending(false);
    if (claim.status === "failed") {
      setClaimFailed(claim);
      return;
    }
    router.replace("/animals");
    router.refresh();
  }

  if (claimFailed) {
    return (
      <div className="flex flex-col gap-4">
        <ChosenUsernameNotice result={claimFailed} />
        <p>
          <Link href="/animals" className="link">
            Continue to the catalog
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 font-bold">
        Email
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          className="field"
        />
      </label>
      <label className="flex flex-col gap-1.5 font-bold">
        Password
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className="field"
        />
      </label>
      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
      <button
        type="submit"
        disabled={pending}
        className={buttonClass()}
      >
        {pending ? "Logging in…" : "Log in"}
      </button>
    </form>
  );
}
