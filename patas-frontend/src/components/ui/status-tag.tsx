import { animalStatusLabel, applicationStatusLabel } from "@/lib/adoption-status";

const TAG =
  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-sm font-bold leading-tight";

// A status this version does not know falls back to the quiet look.
const QUIET = "bg-line text-ink";

const ANIMAL_LOOK = new Map([
  ["available", "bg-ok-soft text-ok"],
  ["reserved", "bg-apricot text-ink"],
  ["adopted", "bg-petrol text-white"],
]);

const APPLICATION_LOOK = new Map([
  ["open", "bg-apricot text-ink"],
  ["accepted", "bg-ok-soft text-ok"],
  ["adopted", "bg-petrol text-white"],
]);

export function AnimalStatusTag({ status }: { status: string }) {
  return (
    <span className={`${TAG} ${ANIMAL_LOOK.get(status) ?? QUIET}`}>
      {animalStatusLabel(status)}
    </span>
  );
}

export function RequestStatusTag({ status }: { status: string }) {
  return (
    <span className={`${TAG} ${APPLICATION_LOOK.get(status) ?? QUIET}`}>
      {applicationStatusLabel(status)}
    </span>
  );
}
