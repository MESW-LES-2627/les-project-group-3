"use client";

import { useState, useTransition } from "react";

import { suspendAdminUserAction } from "@/app/admin/reports/actions";
import { buttonClass } from "@/components/ui/button-class";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { suspendUserConfirmation } from "@/lib/confirmation";

export function SuspendUser({
  userId,
  displayName,
}: {
  userId: string;
  displayName: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleConfirm() {
    setError(null);
    startTransition(async () => {
      const outcome = await suspendAdminUserAction(userId);
      if (outcome.ok) {
        setOpen(false);
      } else {
        setError(outcome.message);
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={pending}
        className={buttonClass("dangerOutline")}
      >
        Suspend user
      </button>
      <ConfirmDialog
        open={open}
        confirmation={suspendUserConfirmation(displayName)}
        confirmLabel="Suspend user"
        pendingLabel="Suspending…"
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
