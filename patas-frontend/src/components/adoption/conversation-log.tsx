"use client";

import { useState, useSyncExternalStore, useTransition } from "react";

import {
  LOG_ENTRY_MAX,
  groupLog,
  localToday,
  logProblem,
  LOG_MESSAGES,
  type AddLogEntryAction,
  type DeleteLogEntryAction,
  type EditLogEntryAction,
  type LogEntry,
} from "@/lib/conversation-log";

type ConversationLogProps = {
  applicationId: string;
  // The caller's own entries, read when the page was rendered.
  entries: readonly LogEntry[];
  // Only while the request is accepted; after that the log only reads.
  editable: boolean;
  add: AddLogEntryAction;
  edit: EditLogEntryAction;
  remove: DeleteLogEntryAction;
};

// What the form is doing: nothing, writing a new entry, or changing one.
type Editing = { kind: "new" } | { kind: "edit"; id: string } | null;

const DAY_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

// "2026-12-06" as "06 Dec 2026". Read at midnight UTC and shown in UTC, so the day
// never moves whatever the person's time zone.
function formatDay(day: string): string {
  return DAY_FORMAT.format(new Date(`${day}T00:00:00Z`));
}

function subscribeToNothing(): () => void {
  return () => {};
}

// The browser's day. The server does not know the person's time zone, so while the
// page is first drawn there is no "today" yet and nothing counts as upcoming.
function useLocalToday(): string | null {
  return useSyncExternalStore(subscribeToNothing, localToday, () => null);
}

// US-38: the private log each side keeps on a request (ADR 0036). Saved by the
// backend; after each change the action refreshes the page, which passes the new
// entries in.
export function ConversationLog({
  applicationId,
  entries,
  editable,
  add,
  edit,
  remove,
}: ConversationLogProps) {
  const today = useLocalToday();
  const [editing, setEditing] = useState<Editing>(null);
  const [day, setDay] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // With no "today" yet, a far-off day keeps every entry in the main list.
  const { upcoming, past } = groupLog(entries, today ?? "9999-12-31");

  function open(next: Editing, entry?: LogEntry) {
    setEditing(next);
    setDay(entry?.entry_date ?? localToday());
    setText(entry?.body ?? "");
    setError(null);
  }

  function close() {
    setEditing(null);
    setError(null);
  }

  function save() {
    const problem = logProblem(text);
    if (problem) {
      setError(LOG_MESSAGES[problem]);
      return;
    }
    const target = editing;
    startTransition(async () => {
      const outcome =
        target?.kind === "edit"
          ? await edit(applicationId, target.id, day, text)
          : await add(applicationId, day, text);
      if (outcome.ok) {
        setEditing(null);
        return;
      }
      setError(outcome.message);
      // The entry is gone or the request ended: the page now shows that, so the
      // form closes and only the message stays.
      if (outcome.problem === "not-found" || outcome.problem === "closed") {
        setEditing(null);
      }
    });
  }

  function erase(entry: LogEntry) {
    if (!window.confirm("Delete this entry from your log?")) {
      return;
    }
    setError(null);
    startTransition(async () => {
      const outcome = await remove(applicationId, entry.id);
      if (!outcome.ok) {
        setError(outcome.message);
      }
    });
  }

  const form = (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      className="grid gap-3 rounded-2xl bg-surface p-4 ring-1 ring-line"
    >
      <label className="grid gap-1 text-sm font-semibold text-forest">
        Date
        <input
          type="date"
          required
          value={day}
          onChange={(event) => setDay(event.target.value)}
          className="min-h-11 w-fit rounded-xl bg-background px-3 text-sm font-normal text-ink ring-1 ring-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
        />
      </label>
      <label className="grid gap-1 text-sm font-semibold text-forest">
        Note
        <textarea
          rows={3}
          value={text}
          maxLength={LOG_ENTRY_MAX}
          onChange={(event) => setText(event.target.value)}
          className="resize-y rounded-xl bg-background px-3 py-2 text-sm font-normal text-ink ring-1 ring-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-xl bg-forest px-4 text-sm font-semibold text-white transition hover:bg-forest/90 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          onClick={close}
          disabled={pending}
          className="min-h-11 rounded-xl px-4 text-sm font-semibold text-muted ring-1 ring-line transition hover:text-forest disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
        >
          Cancel
        </button>
        <span className="ml-auto text-xs text-muted">
          {text.trim().length}/{LOG_ENTRY_MAX}
        </span>
      </div>
    </form>
  );

  function row(entry: LogEntry) {
    if (editable && editing?.kind === "edit" && editing.id === entry.id) {
      return <li key={entry.id}>{form}</li>;
    }
    return (
      <li
        key={entry.id}
        className="flex flex-col gap-1 border-b border-line py-3 last:border-b-0 sm:flex-row sm:gap-4"
      >
        <time
          dateTime={entry.entry_date}
          className="shrink-0 text-sm font-semibold text-forest sm:w-28"
        >
          {formatDay(entry.entry_date)}
        </time>
        <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm text-ink">
          {entry.body}
        </p>
        {editable ? (
          <div className="flex shrink-0 gap-3 text-sm">
            <button
              type="button"
              onClick={() => open({ kind: "edit", id: entry.id }, entry)}
              // One form at a time, so an open draft is never thrown away.
              disabled={pending || editing !== null}
              aria-label={`Edit the entry of ${formatDay(entry.entry_date)}`}
              className="min-h-11 font-semibold text-leaf underline-offset-4 hover:underline disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => erase(entry)}
              disabled={pending || editing !== null}
              aria-label={`Delete the entry of ${formatDay(entry.entry_date)}`}
              className="min-h-11 font-semibold text-red-700 underline-offset-4 hover:underline disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            >
              Delete
            </button>
          </div>
        ) : null}
      </li>
    );
  }

  return (
    <section aria-labelledby="log-heading" className="grid gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="log-heading" className="text-lg font-semibold text-forest">
          My log
        </h2>
        <p className="text-sm text-muted">Only you can see this.</p>
        {editable && editing === null ? (
          <button
            type="button"
            onClick={() => open({ kind: "new" })}
            disabled={pending}
            className="ml-auto min-h-11 rounded-xl px-4 text-sm font-semibold text-forest ring-1 ring-line transition hover:bg-surface disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
          >
            + New entry
          </button>
        ) : null}
      </div>

      {!editable ? (
        <p className="text-sm text-muted">
          This request has ended: your log can still be read but no longer
          changed.
        </p>
      ) : null}

      {editable && editing?.kind === "new" ? form : null}

      {error ? (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}

      {entries.length === 0 ? (
        <p className="text-sm text-muted">
          {editable
            ? "Nothing here yet. Notes and reminders you add stay private."
            : "You kept no notes on this request."}
        </p>
      ) : null}

      {upcoming.length > 0 ? (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
            Upcoming
          </h3>
          <ul>{upcoming.map(row)}</ul>
        </div>
      ) : null}

      {past.length > 0 ? <ul>{past.map(row)}</ul> : null}
    </section>
  );
}
