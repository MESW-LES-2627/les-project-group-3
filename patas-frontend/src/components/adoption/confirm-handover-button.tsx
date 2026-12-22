"use client";

import { useState, useTransition } from "react";

import { buttonClass } from "@/components/ui/button-class";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  handoverConfirmation,
  type ConfirmHandoverAction,
} from "@/lib/adoption";

type ConfirmHandoverButtonProps = {
  applicationId: string;
  animalId: string;
  animalName: string;
  otherSideConfirmed: boolean;
  action: ConfirmHandoverAction;
};

export function ConfirmHandoverButton({
  applicationId,
  animalId,
  animalName,
  otherSideConfirmed,
  action,
}: ConfirmHandoverButtonProps) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleConfirm() {
    setError(null);
    startTransition(async () => {
      const outcome = await action(applicationId, animalId);
      // On success the action revalidated the page, which now shows the new state.
      if (outcome.ok) {
        setOpen(false);
      } else {
        setError(outcome.message);
      }
    });
  }

  return (
    <div className="flex flex-col items-start gap-4 max-sm:items-center">
      <p className="text-lg font-bold leading-snug">
        {otherSideConfirmed
          ? "The other side has confirmed the handover. Confirm to complete the adoption."
          : "Nobody has confirmed the handover yet. The adoption is complete when you both do."}
      </p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={pending}
        className={buttonClass()}
      >
        Confirm handover
      </button>
      <ConfirmDialog
        open={open}
        confirmation={handoverConfirmation(animalName, otherSideConfirmed)}
        confirmLabel="Confirm handover"
        pendingLabel="Confirming…"
        pending={pending}
        error={error}
        onConfirm={handleConfirm}
        onCancel={() => {
          setOpen(false);
          setError(null);
        }}
      />
    </div>
  );
}
