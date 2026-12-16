"use client";

import { ChevronDown, Clock } from "lucide-react";
import { useEffect, useState } from "react";

import {
  formatTimelineTimestamp,
  timelineEntryLabel,
  type LoadTimelineAction,
  type TimelineResult,
} from "@/lib/timeline";

type RequestTimelineProps = {
  applicationId: string;
  refreshKey: string;
  loadTimeline: LoadTimelineAction;
};

type LoadedTimeline = {
  key: string;
  retry: number;
  result: TimelineResult;
};

export function RequestTimeline({
  applicationId,
  refreshKey,
  loadTimeline,
}: RequestTimelineProps) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<LoadedTimeline | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const isCurrent =
    loaded !== null &&
    loaded.key === refreshKey &&
    loaded.retry === retryCount;

  useEffect(() => {
    if (!open || isCurrent) {
      return;
    }
    let cancelled = false;
    void loadTimeline(applicationId).then((result) => {
      if (!cancelled) {
        setLoaded({ key: refreshKey, retry: retryCount, result });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, isCurrent, applicationId, refreshKey, retryCount, loadTimeline]);

  const panelId = `timeline-${applicationId}`;

  return (
    <div className="mt-4 border-t border-line pt-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center justify-between gap-2 rounded-lg py-1 text-left text-sm font-medium text-forest transition hover:text-leaf focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
      >
        <span className="inline-flex items-center gap-2">
          <Clock aria-hidden="true" className="size-4 text-muted" />
          Request timeline
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`size-4 text-muted transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open ? (
        <div id={panelId} className="mt-3">
          {!isCurrent ? (
            <p className="text-xs text-muted">Loading timeline...</p>
          ) : loaded.result.kind !== "ok" ? (
            <div className="flex items-center gap-3 text-xs text-muted">
              <span>Could not load the timeline right now.</span>
              <button
                type="button"
                onClick={() => setRetryCount((n) => n + 1)}
                className="font-semibold text-forest underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              >
                Try again
              </button>
            </div>
          ) : loaded.result.entries.length === 0 ? (
            <p className="text-xs text-muted">No timeline entries yet.</p>
          ) : (
            <ol
              aria-label="Request timeline"
              className="relative ml-2 space-y-4 border-l border-line pl-5"
            >
              {loaded.result.entries.map((entry) => (
                <li key={entry.id} className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute -left-[25px] top-1.5 size-2.5 rounded-full border-2 border-surface bg-forest"
                  />
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <p className="text-sm font-medium text-forest">
                      {timelineEntryLabel(entry)}
                    </p>
                    <time
                      dateTime={entry.created_at}
                      className="text-xs text-muted"
                    >
                      {formatTimelineTimestamp(entry.created_at)} UTC
                    </time>
                  </div>
                  {entry.note ? (
                    <p className="mt-1.5 whitespace-pre-wrap rounded-lg border border-line bg-background/60 px-3 py-2 text-xs leading-5 text-muted">
                      {entry.note}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </div>
      ) : null}
    </div>
  );
}
