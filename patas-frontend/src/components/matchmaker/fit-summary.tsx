import { Check, CircleQuestionMark, TriangleAlert } from "lucide-react";

import type { SwipeAnimal } from "@/lib/matchmaker-swipes";

type Fit = NonNullable<SwipeAnimal["fit"]>;

const REASON_LOOK: Record<
  Fit["reasons"][number]["kind"],
  { Icon: typeof Check; icon: string }
> = {
  strength: { Icon: Check, icon: "text-ok" },
  concern: { Icon: TriangleAlert, icon: "text-warn" },
  unknown: { Icon: CircleQuestionMark, icon: "text-muted" },
};

// The score and why, wherever the Matchmaker shows an animal.
export function FitSummary({ fit }: { fit: Fit }) {
  return (
    <div>
      <p className="flex items-baseline gap-2.5">
        {fit.is_compatible ? (
          <>
            <span className="font-sign text-5xl font-extrabold leading-none text-petrol">
              {fit.score}
            </span>
            <span className="font-bold">fit score. Looks like a fit</span>
          </>
        ) : (
          <span className="rounded-md bg-warn-soft px-2.5 py-1 font-bold text-warn">
            Not suitable for your home
          </span>
        )}
      </p>
      <ul className="mt-3 grid gap-2 leading-snug">
        {fit.reasons.map((reason, index) => {
          const { Icon, icon } = REASON_LOOK[reason.kind];
          return (
            <li key={`${reason.kind}-${index}`} className="flex gap-2.5">
              <Icon
                aria-hidden="true"
                className={`mt-0.5 size-5 shrink-0 ${icon}`}
              />
              {reason.text}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
