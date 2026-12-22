import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { buttonClass } from "@/components/ui/button-class";

// `announce` is true only for the result of an action (saved, deleted, failed):
// those are read out by screen readers; the running count and status are not.
export type BarMessage = {
  tone: "neutral" | "success" | "error";
  text: string;
  announce: boolean;
};

type SaveBarProps = {
  message: BarMessage;
  pending: boolean;
  submitLabel: string;
  pendingLabel: string;
};

export function SaveBar({
  message,
  pending,
  submitLabel,
  pendingLabel,
}: SaveBarProps) {
  const Icon =
    message.tone === "success"
      ? CircleCheck
      : message.tone === "error"
        ? CircleAlert
        : null;
  const failed = message.tone === "error";

  return (
    <div className="sticky bottom-0 z-10 -mx-4 border-t border-line bg-porcelain px-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3.5 sm:mx-0 sm:px-0 lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className={`flex min-w-0 items-center font-bold leading-snug ${
            failed ? "text-danger" : "text-ink"
          }`}
        >
          {Icon && (
            <Icon
              aria-hidden="true"
              className={`mr-2 size-5 shrink-0 ${failed ? "" : "text-ok"}`}
            />
          )}
          <p>{message.announce ? null : message.text}</p>
          <p role="status">
            {message.announce && !failed ? message.text : null}
          </p>
          <p role="alert">{message.announce && failed ? message.text : null}</p>
        </div>
        <button
          type="submit"
          disabled={pending}
          className={buttonClass()}
        >
          {pending && (
            <LoaderCircle
              aria-hidden="true"
              className="size-4 motion-safe:animate-spin"
            />
          )}
          {pending ? pendingLabel : submitLabel}
        </button>
      </div>
    </div>
  );
}
