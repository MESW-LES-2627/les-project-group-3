"use client";

import { useState, useTransition } from "react";

import { buttonClass } from "@/components/ui/button-class";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { unpublishConfirmation } from "@/lib/confirmation";
import { unpublishAnimalAction } from "./actions";

export function UnpublishButton({
  animalId,
  animalName,
}: {
  animalId: string;
  animalName: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleConfirm() {
    setError(null);
    startTransition(async () => {
      const result = await unpublishAnimalAction(animalId);
      if (result?.error) {
        setError(result.error);
      } else {
        setOpen(false);
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={pending}
        className={buttonClass("secondary", "sm")}
      >
        Unpublish
      </button>
      <ConfirmDialog
        open={open}
        confirmation={unpublishConfirmation(animalName)}
        confirmLabel="Unpublish"
        pendingLabel="Unpublishing…"
        pending={pending}
        error={error}
        onConfirm={handleConfirm}
        onCancel={() => {
          setOpen(false);
          setError(null);
        }}
      />
    </>
  );
}
