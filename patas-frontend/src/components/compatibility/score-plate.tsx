import { NamePlate } from "@/components/ui/name-plate";

// The score as a house number.
export function ScorePlate({ score }: { score: number }) {
  return (
    <div
      role="img"
      aria-label={`${score} out of 100`}
      className="flex shrink-0 flex-col items-center gap-1.5"
    >
      <NamePlate className="text-6xl tabular-nums motion-safe:animate-hang">
        {score}
      </NamePlate>
      <span aria-hidden="true" className="text-sm font-medium text-muted">
        out of 100
      </span>
    </div>
  );
}
