"use client";

import { useState, useTransition } from "react";

import {
  dismissAdminListingReportAction,
  dismissAdminMessageReportAction,
  dismissAdminRequestReportAction,
} from "@/app/admin/reports/actions";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { dismissReportConfirmation } from "@/lib/confirmation";

// Dismissing leaves the target as it is (ADR 0038 decision 6); once the page
// revalidates, the report is no longer in the queue and this panel goes away.
export function DismissReport({
  reportId,
  animalName,
  targetType = "listing",
}: {
  reportId: string;
  animalName: string;
  targetType?: "listing" | "request" | "conversation";
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleConfirm() {
    setError(null);
    startTransition(async () => {
      const outcome =
        targetType === "request"
          ? await dismissAdminRequestReportAction(reportId)
          : targetType === "conversation"
            ? await dismissAdminMessageReportAction(reportId)
            : await dismissAdminListingReportAction(reportId);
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
        className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface px-5 text-sm font-semibold text-muted transition hover:border-forest hover:text-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:opacity-60"
      >
        Dismiss report
      </button>
      <ConfirmDialog
        open={open}
        confirmation={dismissReportConfirmation(animalName, targetType)}
        confirmLabel="Dismiss report"
        pendingLabel="Dismissing…"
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
