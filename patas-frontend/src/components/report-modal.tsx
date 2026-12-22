"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";

import { FieldError } from "@/components/matchmaker/field-error";
import { buttonClass } from "@/components/ui/button-class";
import {
  REPORT_MESSAGES,
  reportReasonIsValid,
  type ReportAction,
  type ReportTarget,
} from "@/lib/reporting";

const CANCEL = buttonClass("secondary");
const SUBMIT = buttonClass("danger");

const TARGET_LABELS = {
  animal: "animal listing",
  request: "adoption request",
  conversation: "conversation",
} as const;

type ReportModalProps = {
  open: boolean;
  target: ReportTarget;
  action: ReportAction;
  onSuccess: () => void;
  onCancel: () => void;
};

export function ReportModal({
  open,
  target,
  action,
  onSuccess,
  onCancel,
}: ReportModalProps) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reportReasonIsValid(reason)) {
      setError(REPORT_MESSAGES["invalid-reason"]);
      return;
    }
    setError(null);
    startTransition(async () => {
      const outcome = await action(target, reason.trim());
      if (outcome.ok) {
        onSuccess();
      } else {
        setError(outcome.message);
      }
    });
  }

  function cancel() {
    setReason("");
    setError(null);
    onCancel();
  }

  const label = TARGET_LABELS[target.type];
  const errorId = `${id}-error`;

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) {
          cancel();
        }
      }}
      onClose={() => {
        if (open && pending) {
          ref.current?.showModal();
        } else if (open) {
          cancel();
        }
      }}
      className="dialog w-[min(30rem,calc(100%-2rem))]"
    >
      <h2 id={`${id}-title`} className="font-sign text-3xl font-extrabold leading-none">
        Report this {label}
      </h2>
      <p className="mt-3 text-muted">
        Describe why this {label} should be reviewed.
      </p>
      <form className="mt-5" onSubmit={submit} noValidate aria-busy={pending}>
        <label
          htmlFor={`${id}-reason`}
          className="block font-bold"
        >
          Reason
        </label>
        <textarea
          id={`${id}-reason`}
          name="reason"
          rows={5}
          required
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setError(null);
          }}
          aria-invalid={error !== null}
          aria-describedby={error ? errorId : undefined}
          className="field mt-2"
        />
        {error ? (
          <div role="alert">
            <FieldError id={errorId}>{error}</FieldError>
          </div>
        ) : null}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={cancel}
            disabled={pending}
            className={CANCEL}
          >
            Cancel
          </button>
          <button type="submit" disabled={pending} className={SUBMIT}>
            {pending ? "Submitting…" : "Submit report"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
