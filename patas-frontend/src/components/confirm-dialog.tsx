"use client";

import { useEffect, useId, useRef } from "react";

import { buttonClass } from "@/components/ui/button-class";
import { FieldError } from "@/components/matchmaker/field-error";
import type { Confirmation } from "@/lib/confirmation";

const CONFIRM = buttonClass();
const CANCEL = buttonClass("secondary");

type ConfirmDialogProps = {
  open: boolean;
  confirmation: Confirmation;
  confirmLabel: string;
  pendingLabel: string;
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

// The browser's own modal <dialog>: showModal() gives the backdrop, Escape, an
// inert page behind it and focus kept inside; closing returns focus to the
// button that opened it. A failed action keeps it open with the error inside.
export function ConfirmDialog({
  open,
  confirmation,
  confirmLabel,
  pendingLabel,
  pending,
  error,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);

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

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      aria-describedby={confirmation.message ? `${id}-message` : undefined}
      onCancel={(event) => {
        // Escape: the open prop decides, and nothing closes mid-action.
        event.preventDefault();
        if (!pending) {
          onCancel();
        }
      }}
      onClose={() => {
        // A second Escape closes it anyway (Chrome). Mid-action, open it again so
        // the result still shows; otherwise tell the opener, or the open prop
        // stays true and the button can no longer reopen it.
        if (pending) {
          ref.current?.showModal();
        } else if (open) {
          onCancel();
        }
      }}
      className="dialog w-[min(28rem,calc(100%-2rem))]"
    >
      <h2 id={`${id}-title`} className="font-sign text-3xl font-extrabold leading-none">
        {confirmation.title}
      </h2>
      {confirmation.message ? (
        <p id={`${id}-message`} className="mt-3 text-muted">
          {confirmation.message}
        </p>
      ) : null}
      {error ? (
        <div role="alert">
          <FieldError id={`${id}-error`}>{error}</FieldError>
        </div>
      ) : null}
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        {/* First, so it gets the focus: the safe choice is the default. */}
        <button type="button" onClick={onCancel} disabled={pending} className={CANCEL}>
          Cancel
        </button>
        <button type="button" onClick={onConfirm} disabled={pending} className={CONFIRM}>
          {pending ? pendingLabel : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
