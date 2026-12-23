"use client";

import type { LucideIcon } from "lucide-react";
import { useId } from "react";

import { FieldError } from "./field-error";

type YesNoFieldProps = {
  name: string;
  question: string;
  icon: LucideIcon;
  value: boolean | null;
  onChange: (value: boolean) => void;
  error?: string | null;
};

const CHOICES = [
  { answer: true, value: "yes", label: "Yes" },
  { answer: false, value: "no", label: "No" },
] as const;

// A yes/no row. The question is the fieldset's legend for screen readers; the
// visible copy is hidden from them so it is not read twice.
export function YesNoField({
  name,
  question,
  icon: Icon,
  value,
  onChange,
  error,
}: YesNoFieldProps) {
  const errorId = useId();
  const invalid = Boolean(error) && value === null;

  return (
    <fieldset
      aria-describedby={error ? errorId : undefined}
      className="min-w-0 py-4"
    >
      <legend className="sr-only">{question}</legend>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span
          aria-hidden="true"
          className="shrink-0 text-petrol"
        >
          <Icon className="size-7" />
        </span>
        <span
          aria-hidden="true"
          className="min-w-0 flex-1 basis-48 text-lg font-bold leading-tight"
        >
          {question}
        </span>
        <div
          className={`inline-flex gap-1 rounded-xl border-[1.5px] bg-surface p-1 ${
            invalid ? "border-danger" : "border-field"
          }`}
        >
          {CHOICES.map((choice) => (
            <label key={choice.value} className="relative flex cursor-pointer">
              <input
                type="radio"
                name={name}
                value={choice.value}
                checked={value === choice.answer}
                onChange={() => onChange(choice.answer)}
                required
                className="peer sr-only"
              />
              <span className="grid min-h-10 min-w-16 place-items-center rounded-lg px-4 font-bold transition-colors duration-150 peer-checked:bg-petrol peer-checked:text-white peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-petrol peer-not-checked:hover:bg-mist motion-reduce:transition-none">
                {choice.label}
              </span>
            </label>
          ))}
        </div>
      </div>
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </fieldset>
  );
}
