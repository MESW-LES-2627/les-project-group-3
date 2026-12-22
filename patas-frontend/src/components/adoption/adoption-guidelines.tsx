import { ChevronDown } from "lucide-react";

import { ADOPTION_GUIDELINES } from "@/lib/adoption-guidelines";

// Read-only suggestions for both sides of an accepted request (US-24, ADR 0027).
export function AdoptionGuidelines({ open = false }: { open?: boolean }) {
  return (
    <details
      open={open}
      className="group rounded-2xl bg-surface shadow-[0_1px_2px_rgb(20_32_74/0.12)]"
    >
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-5 py-3 font-bold hover:text-cobalt [&::-webkit-details-marker]:hidden">
        Before the handover: {ADOPTION_GUIDELINES.length} suggested steps
        <ChevronDown
          aria-hidden="true"
          className="size-5 shrink-0 text-cobalt transition-transform group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <ol className="grid gap-x-10 gap-y-6 px-5 pb-6 pt-2 sm:grid-cols-2">
        {ADOPTION_GUIDELINES.map((step, index) => (
          <li key={step.title} className="flex gap-4">
            <span
              aria-hidden="true"
              className="w-6 shrink-0 font-sign text-4xl font-extrabold leading-[0.85] text-cobalt"
            >
              {index + 1}
            </span>
            <div>
              <p className="font-bold leading-tight">{step.title}</p>
              <ul className="mt-1.5 grid list-disc gap-1 pl-4 text-muted">
                {step.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ol>
    </details>
  );
}
