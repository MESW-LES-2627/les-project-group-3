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
    <div className="border-t border-line pt-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center justify-between gap-2 min-h-11 rounded-lg text-left font-bold transition-colors hover:text-cobalt"
      >
        <span className="inline-flex items-center gap-2">
          <Clock aria-hidden="true" className="size-5 text-cobalt" />
          Request timeline
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`size-5 text-cobalt transition-transform motion-reduce:transition-none ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open ? (
        <div id={panelId} className="mt-3">
          {!isCurrent ? (
            <p className="text-muted">Loading timeline…</p>
          ) : loaded.result.kind !== "ok" ? (
            <div className="flex items-center gap-3 text-muted">
              <span>Could not load the timeline right now.</span>
              <button
                type="button"
                onClick={() => setRetryCount((n) => n + 1)}
                className="link"
              >
                Try again
              </button>
            </div>
          ) : loaded.result.entries.length === 0 ? (
            <p className="text-muted">No timeline entries yet.</p>
          ) : (
            <ol
              aria-label="Request timeline"
              className="relative ml-2 space-y-5 border-l-2 border-line pl-5"
            >
              {loaded.result.entries.map((entry) => (
                <li key={entry.id} className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute -left-[1.6875rem] top-1.5 size-3 rounded-full bg-cobalt outline-3 outline-surface"
                  />
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <p className="font-bold leading-snug">
                      {timelineEntryLabel(entry)}
                    </p>
                    <time
                      dateTime={entry.created_at}
                      className="text-sm text-muted"
                    >
                      {formatTimelineTimestamp(entry.created_at)} UTC
                    </time>
                  </div>
                  {entry.note ? (
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-muted">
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
