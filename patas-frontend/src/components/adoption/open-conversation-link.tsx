import Link from "next/link";
import { buttonClass } from "@/components/ui/button-class";

// From an accepted request to its own page, where the conversation lives (ADR 0027).
export function OpenConversationLink({ applicationId }: { applicationId: string }) {
  return (
    <Link
      href={`/requests/${encodeURIComponent(applicationId)}`}
      className={buttonClass("secondary")}
    >
      Open conversation
    </Link>
  );
}
