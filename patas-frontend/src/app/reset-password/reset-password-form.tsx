"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { authClient } from "@/lib/auth-client";
import {
  mapResetPasswordError,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  validateNewPassword,
} from "@/lib/password-reset";

type ResetPasswordFormProps = {
  readonly token: string;
};

export function ResetPasswordForm({ token }: ResetPasswordFormProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [tokenInvalid, setTokenInvalid] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setTokenInvalid(false);

    const form = new FormData(event.currentTarget);
    const checked = validateNewPassword(
      String(form.get("password")),
      String(form.get("confirmPassword")),
    );
    if (!checked.ok) {
      setError(checked.error);
      return;
    }

    setPending(true);
    const { error: resetError } = await authClient.resetPassword({
      newPassword: checked.password,
      token,
    });
    setPending(false);

    if (resetError) {
      const mapped = mapResetPasswordError(resetError);
      setError(mapped.message);
      setTokenInvalid(mapped.tokenInvalid);
      return;
    }

    router.replace("/login?reset=success");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        New password (at least {PASSWORD_MIN_LENGTH} characters)
        <input
          name="password"
          type="password"
          required
          minLength={PASSWORD_MIN_LENGTH}
          maxLength={PASSWORD_MAX_LENGTH}
          autoComplete="new-password"
          className="rounded border border-neutral-400 px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Confirm new password
        <input
          name="confirmPassword"
          type="password"
          required
          minLength={PASSWORD_MIN_LENGTH}
          maxLength={PASSWORD_MAX_LENGTH}
          autoComplete="new-password"
          className="rounded border border-neutral-400 px-3 py-2"
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
          {tokenInvalid && (
            <>
              {" "}
              <Link href="/forgot-password" className="underline">
                Request a new reset link.
              </Link>
            </>
          )}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-neutral-900 px-3 py-2 text-white disabled:opacity-50"
      >
        {pending ? "Updating password…" : "Set new password"}
      </button>
    </form>
  );
}
