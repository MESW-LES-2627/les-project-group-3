"use client";

import { useState } from "react";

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
      <p
        role="status"
        className="rounded border border-neutral-300 bg-neutral-50 px-3 py-2 text-sm text-neutral-800"
      >
        {RESET_REQUEST_CONFIRMATION}
      </p>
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
        {pending ? "Sending link…" : "Send reset link"}
      </button>
    </form>
  );
}
