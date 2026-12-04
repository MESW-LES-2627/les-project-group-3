"use client";

import { TriangleAlert } from "lucide-react";
import { useState } from "react";

import { ReportModal } from "@/components/report-modal";
import type { ReportAction, ReportTarget } from "@/lib/reporting";

type ReportButtonProps = {
  target: ReportTarget;
  action: ReportAction;
  initiallySubmitted?: boolean;
};

export function ReportButton({
  target,
  action,
  initiallySubmitted = false,
}: ReportButtonProps) {
  const [open, setOpen] = useState(false);
  const [submitted, setSubmitted] = useState(initiallySubmitted);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={submitted}
        className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-800 transition hover:border-red-500 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-60"
      >
        <TriangleAlert aria-hidden="true" className="size-4" />
        {submitted ? "Report submitted" : "Report"}
      </button>
      <ReportModal
        open={open}
        target={target}
        action={action}
        onSuccess={() => {
          setOpen(false);
          setSubmitted(true);
        }}
        onCancel={() => setOpen(false)}
      />
      {submitted ? (
        <span role="status" className="sr-only">
          Report submitted successfully.
        </span>
      ) : null}
    </>
  );
}
