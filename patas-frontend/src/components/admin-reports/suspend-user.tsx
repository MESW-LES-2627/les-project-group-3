"use client";

import { useState, useTransition } from "react";

import { suspendAdminUserAction } from "@/app/admin/reports/actions";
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
        className="inline-flex min-h-11 items-center justify-center rounded-xl border border-red-700 bg-surface px-5 text-sm font-semibold text-red-700 transition hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-800 disabled:opacity-60"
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
