"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";

const BUTTON =
  "inline-flex min-h-11 items-center justify-center rounded-xl px-5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60";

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
        className={`${BUTTON} bg-red-700 text-white hover:bg-red-800 focus-visible:outline-red-800`}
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
        className="m-auto w-[min(30rem,calc(100%-2rem))] rounded-2xl border border-line bg-surface p-6 text-left shadow-lg backdrop:bg-forest/40"
      >
        <h2 id={`${id}-title`} className="text-lg font-semibold text-forest">
          {dialogTitle}
        </h2>
        <p className="mt-2 text-sm text-muted">{dialogDescription}</p>
        <form className="mt-5" onSubmit={submit} noValidate aria-busy={pending}>
          <label
            htmlFor={`${id}-reason`}
            className="block text-sm font-medium text-forest"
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
            className="mt-2 w-full rounded-xl border border-muted/75 bg-surface px-3 py-2.5 text-sm text-forest outline-none transition focus-visible:border-red-700 focus-visible:ring-2 focus-visible:ring-red-700/20"
          />
          {error ? (
            <p
              id={`${id}-error`}
              role="alert"
              className="mt-2 text-sm text-red-800"
            >
              {error}
            </p>
          ) : null}
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={cancel}
              disabled={pending}
              className={`${BUTTON} border border-line bg-surface text-muted hover:border-forest hover:text-forest`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pending}
              className={`${BUTTON} bg-red-700 text-white hover:bg-red-800 focus-visible:outline-red-800`}
            >
              {pending ? "Removing…" : "Confirm removal"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
