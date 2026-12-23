"use client";

import { useState } from "react";

import { NamePlate } from "@/components/ui/name-plate";

const SIDES = [
  { key: "left", label: "The owner confirms" },
  { key: "right", label: "The adopter confirms" },
] as const;

function outcome(left: boolean, right: boolean): string {
  if (left && right) return "Both confirmed. Bolota is home.";
  if (left || right) return "One screw is in. The other side still has to confirm.";
  return "Nobody has confirmed yet.";
}

// Shows the rule of a handover by letting people try it: one screw per side, and the
// plate only hangs straight with both.
export function HandoverDemo() {
  const [screws, setScrews] = useState({ left: true, right: false });

  return (
    <div className="flex flex-col items-center gap-10 rounded-3xl bg-mist px-5 py-12 sm:px-10">
      <NamePlate
        screws={screws}
        className="text-[clamp(4.25rem,17vw,6.25rem)] lg:text-[5rem] xl:text-[6.25rem]"
      >
        Bolota
      </NamePlate>
      <div className="w-full max-w-sm">
        <div role="group" aria-label="Try a handover" className="grid gap-2">
          {SIDES.map(({ key, label }) => (
            <label
              key={key}
              className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl bg-surface px-4 font-bold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-petrol"
            >
              <input
                type="checkbox"
                checked={screws[key]}
                onChange={(event) =>
                  setScrews((now) => ({ ...now, [key]: event.target.checked }))
                }
                className="size-5 focus-visible:outline-none"
              />
              {label}
            </label>
          ))}
        </div>
        <p aria-live="polite" className="mt-4 text-center text-muted">
          {outcome(screws.left, screws.right)}
        </p>
      </div>
    </div>
  );
}
