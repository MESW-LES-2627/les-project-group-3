"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { claimChosenUsername } from "@/app/confirm-email/actions";
import { ChosenUsernameNotice } from "@/components/chosen-username-notice";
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
        <p className="text-sm">
          <Link href="/animals" className="underline">
            Continue to the catalog
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        Email
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          className="rounded border border-neutral-400 px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Password
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          className="rounded border border-neutral-400 px-3 py-2"
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-neutral-900 px-3 py-2 text-white disabled:opacity-50"
      >
        {pending ? "Logging in…" : "Log in"}
      </button>
    </form>
  );
}
