"use client";

import { useState } from "react";

import { authClient } from "@/lib/auth-client";
import {
  CONFIRM_EMAIL_PATH,
  RESEND_CONFIRMATION,
  resendErrorMessage,
} from "@/lib/email-verification";

type Props = {
  // Known right after sign-up; otherwise the person types it.
  readonly email?: string;
};

// US-45: ask for a new confirmation link. The answer is the same whether or not the
// address has an account waiting, so it says nothing about who is registered.
export function ResendConfirmationForm({ email }: Props) {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSent(false);
    setPending(true);
    const form = new FormData(event.currentTarget);
    const { error: resendError } = await authClient.sendVerificationEmail({
      email: email ?? String(form.get("email")).trim(),
      callbackURL: CONFIRM_EMAIL_PATH,
    });
    setPending(false);
    if (resendError) {
      setError(resendErrorMessage(resendError));
      return;
    }
    setSent(true);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      {!email && (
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
      )}
      {sent && (
        <p
          role="status"
          className="rounded border border-neutral-300 bg-neutral-50 px-3 py-2 text-sm text-neutral-800"
        >
          {RESEND_CONFIRMATION}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded border border-neutral-900 px-3 py-2 text-sm disabled:opacity-50"
      >
        {pending ? "Sending link…" : "Send me a new link"}
      </button>
    </form>
  );
}
