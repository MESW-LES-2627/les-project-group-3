"use client";

import { Check, type LucideIcon } from "lucide-react";
import { useId, useRef } from "react";

import type { Option } from "@/lib/matchmaker-profile";

import { FieldError } from "./field-error";

type OptionCardGroupProps<T extends string> = {
  name: string;
  legend: string;
  options: readonly Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
  // A picked radio cannot be unpicked; this shows a Clear button.
  onClear?: () => void;
  icons?: Partial<Record<T, LucideIcon>>;
  error?: string | null;
  optional?: boolean;
};

// Answers of a word or two sit side by side even on a phone; the ones with an
// explanation need the whole width there.
function columns(options: readonly { description?: string }[]): string {
  const short = options.every((option) => !option.description);
  if (options.length === 4) {
    return `${short ? "grid-cols-2" : ""} sm:grid-cols-2 xl:grid-cols-4`;
  }
  return `${short ? "grid-cols-3" : ""} sm:grid-cols-3`;
}

// One question, answered by picking a card. Native radio inputs sit under the cards
// (visually hidden, still focusable), so the arrow keys, Space and screen readers
// work without any custom keyboard code. The picked card turns to enamel and gets a
// check, so it never rests on colour alone.
export function OptionCardGroup<T extends string>({
  name,
  legend,
  options,
  value,
  onChange,
  onClear,
  icons,
  error,
  optional = false,
}: OptionCardGroupProps<T>) {
  const errorId = useId();
  const invalid = Boolean(error) && value === null;
  const fieldset = useRef<HTMLFieldSetElement>(null);

  function clear() {
    onClear?.();
    // The button hides itself, so move focus to the question.
    fieldset.current?.querySelector<HTMLInputElement>("input[type=radio]")?.focus();
  }

  return (
    <fieldset
      ref={fieldset}
      aria-describedby={error ? errorId : undefined}
      className="relative min-w-0"
    >
      <legend
        className={`mb-3 text-lg font-bold leading-tight ${onClear ? "pr-16" : ""}`}
      >
        {legend}
      </legend>
      {onClear && (
        // Beside the question, out of the flow, so the cards never shift.
        <button
          type="button"
          onClick={clear}
          disabled={value === null}
          aria-label={`Clear ${legend.toLowerCase()}`}
          className={`absolute right-0 top-0 rounded font-bold leading-tight text-petrol underline-offset-4 hover:underline ${
            value === null ? "invisible" : ""
          }`}
        >
          Clear
        </button>
      )}
      <div
        className={`grid gap-2 sm:gap-3 ${columns(options)}`}
      >
        {options.map((option) => {
          // Annotated: TypeScript cannot use a lookup by a generic key as a component.
          const Icon: LucideIcon | undefined = icons?.[option.value];
          const picked = value === option.value;
          return (
            <label key={option.value} className="relative flex cursor-pointer">
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={picked}
                onChange={() => onChange(option.value)}
                required={!optional}
                className="peer sr-only"
              />
              <span
                className={`flex w-full flex-col gap-1.5 rounded-xl border-[1.5px] px-3 py-4 transition-colors sm:px-4 duration-150 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-petrol motion-reduce:transition-none ${
                  picked
                    ? "enamel-choice border-petrol"
                    : `bg-surface hover:border-petrol ${invalid ? "border-danger" : "border-field"}`
                }`}
              >
                {Icon && (
                  <Icon
                    aria-hidden="true"
                    className={`mb-1 size-7 ${picked ? "text-apricot" : "text-petrol"}`}
                  />
                )}
                <span className="flex items-start justify-between gap-1.5 font-bold leading-tight">
                  {option.label}
                  {picked ? (
                    <Check aria-hidden="true" className="size-4 shrink-0" />
                  ) : null}
                </span>
                {option.description && (
                  <span className={`text-[0.9375rem] leading-snug ${picked ? "text-white" : "text-muted"}`}>
                    {option.description}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </fieldset>
  );
}
