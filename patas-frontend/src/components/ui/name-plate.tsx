import type { ReactNode } from "react";

// Which screws are in. A listed animal has both; during a handover each side's
// confirmation drives one in (see HandoverConfirmation).
type Screws = { left: boolean; right: boolean };

const BOTH: Screws = { left: true, right: true };

function hungBy({ left, right }: Screws): "both" | "left" | "right" | "none" {
  if (left && right) return "both";
  if (left) return "left";
  return right ? "right" : "none";
}

// A word longer than this is written smaller, so a long name fits instead of being cut.
const FULL_SIZE_LETTERS = 8;
const SMALLEST = 0.5;

function letterSize(children: ReactNode): string | undefined {
  if (typeof children !== "string") return undefined;
  const longest = Math.max(...children.split(/\s+/).map((word) => word.length));
  if (longest <= FULL_SIZE_LETTERS) return undefined;
  return `${Math.max(SMALLEST, FULL_SIZE_LETTERS / longest).toFixed(2)}em`;
}

type NamePlateProps = {
  children: ReactNode;
  screws?: Screws;
  // Sets the font size; the whole plate scales with it.
  className?: string;
};

// An enamel house plate with a name on it. The screws are decoration: whoever shows
// a state with them also says it in words.
export function NamePlate({
  children,
  screws = BOTH,
  className = "text-2xl",
}: NamePlateProps) {
  return (
    <span className={`plate ${className}`} data-hung={hungBy(screws)}>
      <span aria-hidden="true" className="plate-screw" data-in={screws.left} />
      <span
        className="min-w-0 whitespace-normal py-[0.06em] text-center text-balance [overflow-wrap:anywhere]"
        style={{ fontSize: letterSize(children) }}
      >
        {children}
      </span>
      <span aria-hidden="true" className="plate-screw" data-in={screws.right} />
    </span>
  );
}
