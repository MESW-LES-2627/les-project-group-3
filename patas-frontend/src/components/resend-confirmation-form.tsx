"use client";

import { useState } from "react";

import { buttonClass } from "@/components/ui/button-class";
import { Notice } from "@/components/ui/notice";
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
      )}
      {sent && (
        <Notice tone="ok" role="status">
          {RESEND_CONFIRMATION}
        </Notice>
      )}
      {error && (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      )}
      <button
        type="submit"
        disabled={pending}
        className={buttonClass("secondary")}
      >
        {pending ? "Sending link…" : "Send me a new link"}
      </button>
    </form>
  );
}
