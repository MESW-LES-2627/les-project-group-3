"use client";

import { useState, useTransition } from "react";

import {
  dismissAdminListingReportAction,
  dismissAdminMessageReportAction,
  dismissAdminRequestReportAction,
} from "@/app/admin/reports/actions";
import { buttonClass } from "@/components/ui/button-class";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { dismissReportConfirmation } from "@/lib/confirmation";

const DISMISS_ACTIONS = {
  listing: dismissAdminListingReportAction,
  request: dismissAdminRequestReportAction,
  conversation: dismissAdminMessageReportAction,
} as const;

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
      const outcome = await DISMISS_ACTIONS[targetType](reportId);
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
        className={buttonClass("secondary")}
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
