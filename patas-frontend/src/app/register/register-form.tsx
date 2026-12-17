"use client";

import Link from "next/link";
import { useState } from "react";

import { ResendConfirmationForm } from "@/components/resend-confirmation-form";
import { authClient } from "@/lib/auth-client";
import {
  checkYourEmailMessage,
  confirmEmailCallback,
  EXISTING_ACCOUNT_NOTE,
} from "@/lib/email-verification";
import { USERNAME_RULE } from "@/lib/username";

import { checkUsername } from "./actions";

export function RegisterForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const form = new FormData(event.currentTarget);
    const username = String(form.get("username")).trim();
    const email = String(form.get("email")).trim();
    const check = await checkUsername(username);
    if (!check.ok) {
      setPending(false);
      setError(check.error);
      return;
    }
    // US-45: no session until the address is confirmed. The username waits on the
    // server, and is claimed once the link in the email has signed the account in.
    const { error } = await authClient.signUp.email({
      name: String(form.get("name")),
      email,
      password: String(form.get("password")),
      callbackURL: confirmEmailCallback(username),
    });
    setPending(false);
    if (error) {
      setError(error.message ?? "Registration failed");
      return;
    }
    setSentTo(email);
  }

  if (sentTo) {
    return (
      <div className="flex flex-col gap-4">
        <div
          role="status"
          className="flex flex-col gap-2 rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          <p className="font-semibold">Check your email</p>
          <p>{checkYourEmailMessage(sentTo)}</p>
        </div>
        <p className="text-sm text-neutral-700">
          {EXISTING_ACCOUNT_NOTE}{" "}
          <Link href="/forgot-password" className="underline">
            Reset your password
          </Link>
        </p>
        <p className="text-sm text-neutral-700">
          No email? Check your spam folder, or ask for a new link.
        </p>
        <ResendConfirmationForm email={sentTo} />
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        Name
        <input
          name="name"
          type="text"
          required
          autoComplete="name"
          className="rounded border border-neutral-400 px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Username
        <input
          name="username"
          type="text"
          required
          minLength={3}
          maxLength={30}
          autoComplete="username"
          aria-describedby="username-rule"
          className="rounded border border-neutral-400 px-3 py-2"
        />
        <span id="username-rule" className="text-xs text-neutral-600">
          {USERNAME_RULE} Others see it next to your name.
        </span>
      </label>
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
        Password (at least 8 characters)
        <input
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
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
        {pending ? "Creating account…" : "Create account"}
      </button>
    </form>
  );
}
