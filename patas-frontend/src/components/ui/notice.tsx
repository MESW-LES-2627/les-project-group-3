import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

const TONES = {
  info: { Icon: Info, box: "bg-mist text-ink", icon: "text-petrol" },
  ok: { Icon: CircleCheck, box: "bg-ok-soft text-ink", icon: "text-ok" },
  warn: { Icon: TriangleAlert, box: "bg-warn-soft text-ink", icon: "text-warn" },
  danger: { Icon: CircleAlert, box: "bg-danger-soft text-danger-deep", icon: "text-danger" },
} as const;

type NoticeProps = {
  tone?: keyof typeof TONES;
  // "alert" interrupts a screen reader, "status" waits; none for text already there.
  role?: "alert" | "status";
  children: ReactNode;
  className?: string;
};

// A message with an icon, so its tone never rests on colour alone.
export function Notice({
  tone = "info",
  role,
  children,
  className = "",
}: NoticeProps) {
  const { Icon, box, icon } = TONES[tone];
  return (
    <div
      role={role}
      className={`flex items-start gap-3 rounded-xl px-4 py-3.5 text-base leading-6 ${box} ${className}`}
    >
      <Icon aria-hidden="true" className={`mt-0.5 size-5 shrink-0 ${icon}`} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
