"use client";

import { TriangleAlert } from "lucide-react";
import { useState } from "react";

import { buttonClass } from "@/components/ui/button-class";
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
        className={buttonClass("quietDanger", "sm")}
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
