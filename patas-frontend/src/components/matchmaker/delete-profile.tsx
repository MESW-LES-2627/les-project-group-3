"use client";

import { Trash2 } from "lucide-react";
import { useState, useTransition } from "react";

import { buttonClass } from "@/components/ui/button-class";
import type { DeleteOutcome, FormWording } from "@/lib/matchmaker-profile";

import { FieldError } from "./field-error";

type DeleteProfileProps = {
  remove: () => Promise<DeleteOutcome>;
  onDeleted: () => void;
  wording: FormWording["remove"];
};

// Deleting needs a second, deliberate step, inline rather than in a dialog.
export function DeleteProfile({
  remove,
  onDeleted,
  wording,
}: DeleteProfileProps) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function confirmDelete() {
    setError(null);
    startTransition(async () => {
      const result = await remove();
      if (result.ok) {
        onDeleted();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <section aria-labelledby="delete-heading" className="py-10">
      <h2 id="delete-heading" className="font-sign text-3xl font-extrabold leading-none">
        {wording.title}
      </h2>
      <p className="mt-2 max-w-prose text-muted">
        {wording.why}
      </p>
      {confirming ? (
        <div
          role="group"
          aria-label={wording.groupLabel}
          onKeyDown={(event) => {
            if (event.key === "Escape") setConfirming(false);
          }}
          className="mt-5 flex flex-wrap items-center gap-3"
        >
          <p className="w-full font-bold sm:w-auto">
            {wording.question}
          </p>
          <button
            type="button"
            autoFocus
            disabled={pending}
            onClick={() => setConfirming(false)}
            className={buttonClass("secondary")}
          >
            Keep it
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={confirmDelete}
            className={buttonClass("danger")}
          >
            {pending ? wording.pending : wording.confirm}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className={`mt-5 ${buttonClass("dangerOutline")}`}
        >
          <Trash2 aria-hidden="true" className="size-5" />
          {wording.title}
        </button>
      )}
      {error && <FieldError id="delete-error">{error}</FieldError>}
    </section>
  );
}
