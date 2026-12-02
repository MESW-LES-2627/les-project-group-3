"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { clearVisitorAnswersAction } from "@/app/matchmaker/actions";
import { authClient } from "@/lib/auth-client";

export function LogoutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogout() {
    setPending(true);
    setError(null);

    try {
      // Quiz answers given before logging in must not reach the next person on a
      // shared browser (ADR 0034). Cleared first: if that fails, the user is still
      // signed in and can try again.
      await clearVisitorAnswersAction();
      const { error: signOutError } = await authClient.signOut();
      if (signOutError) {
        setError("Could not log out. Please try again.");
        return;
      }

      router.replace("/login");
      router.refresh();
    } catch {
      setError("Could not log out. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        onClick={handleLogout}
        disabled={pending}
        className="inline-flex min-h-10 items-center justify-center rounded-xl border border-line px-4 text-sm font-semibold text-forest transition hover:border-forest hover:bg-background disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
      >
        {pending ? "Logging out…" : "Log out"}
      </button>
      {error && (
        <p role="alert" className="absolute right-4 top-16 text-xs text-coral">
          {error}
        </p>
      )}
    </div>
  );
}