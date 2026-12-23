"use client";

import Link from "next/link";
import { useState } from "react";

import { ResendConfirmationForm } from "@/components/resend-confirmation-form";
import { buttonClass } from "@/components/ui/button-class";
import { Notice } from "@/components/ui/notice";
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
        <Notice tone="ok" role="status">
          <p className="font-bold">Check your email</p>
          <p>{checkYourEmailMessage(sentTo)}</p>
        </Notice>
        <p className="text-muted">
          {EXISTING_ACCOUNT_NOTE}{" "}
          <Link href="/forgot-password" className="link">
            Reset your password
          </Link>
        </p>
        <p className="text-muted">
          No email? Check your spam folder, or ask for a new link.
        </p>
        <ResendConfirmationForm email={sentTo} />
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 font-bold">
        Name
        <input
          name="name"
          type="text"
          required
          autoComplete="name"
          className="field"
        />
      </label>
      <label className="flex flex-col gap-1.5 font-bold">
        Username
        <input
          name="username"
          type="text"
          required
          minLength={3}
          maxLength={30}
          autoComplete="username"
          aria-describedby="username-rule"
          className="field"
        />
        <span id="username-rule" className="text-[0.9375rem] font-normal leading-snug text-muted">
          {USERNAME_RULE} Others see it next to your name.
        </span>
      </label>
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
        Password (at least 8 characters)
        <input
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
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
        {pending ? "Creating account…" : "Create account"}
      </button>
    </form>
  );
}
