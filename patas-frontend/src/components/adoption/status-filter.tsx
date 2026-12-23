"use client";

import { usePathname, useSearchParams } from "next/navigation";

import { buttonClass } from "@/components/ui/button-class";
import { EmptyState } from "@/components/ui/empty-state";
import { statusFilterOf } from "@/lib/adoption";
import {
  APPLICATION_STATUS,
  applicationStatusLabel,
  type ApplicationStatus,
} from "@/lib/adoption-status";

const FILTERS: (ApplicationStatus | null)[] = [null, ...APPLICATION_STATUS];

type Choose = (status: ApplicationStatus | null) => void;

// The status chosen in the address (?status=), for both request lists.
export function useStatusFilter(): [ApplicationStatus | null, Choose] {
  const searchParams = useSearchParams();
  const pathname = usePathname();

  function choose(status: ApplicationStatus | null) {
    const params = new URLSearchParams(searchParams);
    if (status === null) {
      params.delete("status");
    } else {
      params.set("status", status);
    }
    const query = params.toString();
    // The browser's own history: Next.js keeps useSearchParams in step with it, and
    // nothing goes to the server, since every request is already here.
    window.history.replaceState(
      null,
      "",
      query ? `${pathname}?${query}` : pathname,
    );
  }

  return [statusFilterOf(searchParams.get("status")), choose];
}

export function StatusFilter({
  active,
  choose,
}: {
  active: ApplicationStatus | null;
  choose: Choose;
}) {
  return (
    <div
      role="group"
      aria-label="Filter by status"
      className="mb-6 flex flex-wrap gap-2"
    >
      {FILTERS.map((status) => (
        <button
          key={status ?? "all"}
          type="button"
          aria-pressed={status === active}
          onClick={() => choose(status)}
          className="min-h-10 rounded-lg border-[1.5px] border-field bg-surface px-3.5 text-[0.9375rem] font-bold transition-colors hover:border-petrol aria-pressed:border-petrol aria-pressed:bg-petrol aria-pressed:text-white"
        >
          {status === null ? "All" : applicationStatusLabel(status)}
        </button>
      ))}
    </div>
  );
}

export function NoneWithStatus({
  active,
  choose,
}: {
  active: ApplicationStatus | null;
  choose: Choose;
}) {
  return (
    <EmptyState
      title={`No ${applicationStatusLabel(active ?? "").toLowerCase()} requests`}
      species="rabbit"
      action={
        <button
          type="button"
          onClick={() => choose(null)}
          className={buttonClass("secondary")}
        >
          Show all
        </button>
      }
    />
  );
}
