"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";

import { buttonClass } from "@/components/ui/button-class";


export function AdminRemovalDialog({
  triggerLabel,
  dialogTitle,
  dialogDescription,
  onSubmitReason,
}: {
  triggerLabel: string;
  dialogTitle: string;
  dialogDescription: string;
  onSubmitReason: (
    reason: string,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
}) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const dialog = dialogRef.current;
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
    if (!reason.trim()) {
      setError("Please provide a removal reason.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const outcome = await onSubmitReason(reason.trim());
      if (outcome.ok) {
        setReason("");
        setOpen(false);
      } else {
        setError(outcome.message);
      }
    });
  }

  function cancel() {
    setReason("");
    setError(null);
    setOpen(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={buttonClass("danger")}
      >
        {triggerLabel}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={`${id}-title`}
        onCancel={(event) => {
          event.preventDefault();
          if (!pending) {
            cancel();
          }
        }}
        onClose={() => {
          if (open && pending) {
            dialogRef.current?.showModal();
          } else if (open) {
            cancel();
          }
        }}
        className="dialog w-[min(30rem,calc(100%-2rem))]"
      >
        <h2 id={`${id}-title`} className="font-sign text-3xl font-extrabold leading-none">
          {dialogTitle}
        </h2>
        <p className="mt-3 text-muted">{dialogDescription}</p>
        <form className="mt-5" onSubmit={submit} noValidate aria-busy={pending}>
          <label
            htmlFor={`${id}-reason`}
            className="block font-bold"
          >
            Justification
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
            aria-describedby={error ? `${id}-error` : undefined}
            className="field mt-2"
          />
          {error ? (
            <p
              id={`${id}-error`}
              role="alert"
              className="mt-2 font-bold text-danger"
            >
              {error}
            </p>
          ) : null}
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={cancel}
              disabled={pending}
              className={buttonClass("secondary")}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pending}
              className={buttonClass("danger")}
            >
              {pending ? "Removing…" : "Confirm removal"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
