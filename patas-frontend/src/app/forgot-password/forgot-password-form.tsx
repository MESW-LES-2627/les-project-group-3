"use client";

import { useState } from "react";

import { buttonClass } from "@/components/ui/button-class";
import { Notice } from "@/components/ui/notice";
import { authClient } from "@/lib/auth-client";
import { RESET_REQUEST_CONFIRMATION } from "@/lib/password-reset";
import { PASSWORD_RESET_TOO_MANY_REQUESTS } from "@/lib/rate-limit";

export function ForgotPasswordForm() {
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();

    const { error: requestError } = await authClient.requestPasswordReset({
      email,
      redirectTo: "/reset-password",
    });
    setPending(false);

    if (requestError) {
      setError(
        requestError.status === 429
          ? PASSWORD_RESET_TOO_MANY_REQUESTS
          : (requestError.message ??
              "Could not process your request. Please try again."),
      );
      return;
    }
    setSubmitted(true);
  }

  if (submitted) {
    return (
      <Notice tone="ok" role="status">
        {RESET_REQUEST_CONFIRMATION}
      </Notice>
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
        {pending ? "Sending link…" : "Send reset link"}
      </button>
    </form>
  );
}
