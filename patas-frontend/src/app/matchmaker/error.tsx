"use client";

import { buttonClass } from "@/components/ui/button-class";

export default function MatchmakerError({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-start justify-center gap-4 px-4 py-16">
      <h1 className="font-sign text-5xl font-extrabold leading-none">
        We couldn&apos;t load your profile
      </h1>
      <p className="text-muted">Please try again in a moment.</p>
      <button
        type="button"
        onClick={reset}
        className={buttonClass()}
      >
        Try again
      </button>
    </main>
  );
}
