"use client";

import { X } from "lucide-react";

import { openNotificationAction } from "@/app/notifications/actions";
import type { Toast } from "@/lib/live-events";

export type ShownToast = Toast & { id: string };

type Props = {
  toasts: readonly ShownToast[];
  onDismiss: (id: string) => void;
  onOpen: (id: string) => void;
};

// The toasts of new notifications, in a corner of every page. Screen readers announce
// them. Opening one does what opening it in the notifications list does: it is marked
// read and the person is taken to where it can be acted on (US-39).
export function ToastStack({ toasts, onDismiss, onOpen }: Props) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-3 sm:left-auto sm:right-6 sm:w-96"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="enamel pointer-events-auto flex w-full items-start gap-3 rounded-xl p-4 shadow-[0_16px_40px_-8px_rgb(16_39_46/0.55)] motion-safe:animate-rise-in"
        >
          <div className="flex-1">
            <p className="font-medium leading-6">{toast.text}</p>
            <form
              action={openNotificationAction.bind(null, toast.notificationId)}
              onSubmit={() => onOpen(toast.id)}
            >
              <button
                type="submit"
                className="mt-1 font-bold text-apricot underline underline-offset-4"
              >
                Open
              </button>
            </form>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss"
            className="grid size-9 place-items-center rounded-lg hover:bg-white/10"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
      ))}
    </div>
  );
}
