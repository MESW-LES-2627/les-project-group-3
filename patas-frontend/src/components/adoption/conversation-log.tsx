"use client";

import { Pencil, Trash2 } from "lucide-react";
import {
  useId,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react";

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

function dayFormat(month: "short", year: boolean): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month,
    year: year ? "numeric" : undefined,
    timeZone: "UTC",
  });
}

const FULL_DAY = dayFormat("short", true);
const SHORT_DAY = dayFormat("short", false);

// "2026-12-06" as "06 Dec 2026" (or "06 Dec" on a phone). Read at midnight UTC and
// shown in UTC, so the day never moves whatever the person's time zone.
function formatDay(day: string, format = FULL_DAY): string {
  return format.format(new Date(`${day}T00:00:00Z`));
}

function subscribeToNothing(): () => void {
  return () => {};
}

// The browser's day. The server does not know the person's time zone, so while the
// page is first drawn there is no "today" yet and nothing counts as upcoming.
function useLocalToday(): string | null {
  return useSyncExternalStore(subscribeToNothing, localToday, () => null);
}

const CELL = "px-3 py-3 align-top sm:px-4";
const FIELD =
  "w-full rounded-xl bg-background px-3 text-sm text-ink ring-1 ring-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest";
const ICON_BUTTON =
  "grid size-11 place-items-center rounded-xl text-muted transition hover:bg-background disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest";

// US-38: the private log each side keeps on a request (ADR 0036), as a table of
// dated entries. Saved by the backend; after each change the action refreshes the
// page, which passes the new entries in.
export function ConversationLog({
  applicationId,
  entries,
  editable,
  add,
  edit,
  remove,
}: ConversationLogProps) {
  const today = useLocalToday();
  const formId = useId();
  const [editing, setEditing] = useState<Editing>(null);
  const [day, setDay] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // With no "today" yet, a far-off day keeps every entry in the main list.
  const { upcoming, past } = groupLog(entries, today ?? "9999-12-31");
  const columns = editable ? 3 : 2;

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

  // The row being written: one cell across the table, so the date field is never
  // squeezed into the narrow date column (side by side when wide, stacked on a
  // phone). A <form> cannot wrap table cells, so the fields join the form below
  // the table through its id.
  function editRow(key: string) {
    return (
      <tr key={key} className="border-t border-line bg-leaf/5">
        <td colSpan={columns} className={CELL}>
          <div className="grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-start">
            <label className="grid gap-1 text-xs font-semibold uppercase tracking-wide text-muted">
              Date
              <input
                form={formId}
                type="date"
                required
                value={day}
                onChange={(event) => setDay(event.target.value)}
                className={`${FIELD} min-h-11 w-auto normal-case tracking-normal`}
              />
            </label>
            <label className="grid gap-1 text-xs font-semibold uppercase tracking-wide text-muted">
              Note
              <textarea
                form={formId}
                rows={3}
                value={text}
                maxLength={LOG_ENTRY_MAX}
                onChange={(event) => setText(event.target.value)}
                className={`${FIELD} resize-y py-2 font-normal normal-case tracking-normal`}
              />
              <span className="text-right font-normal normal-case tracking-normal">
                {text.trim().length}/{LOG_ENTRY_MAX}
              </span>
            </label>
            <div className="flex gap-2 sm:flex-col sm:pt-5">
              <button
                type="submit"
                form={formId}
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
            </div>
          </div>
        </td>
      </tr>
    );
  }

  function row(entry: LogEntry) {
    if (editable && editing?.kind === "edit" && editing.id === entry.id) {
      return editRow(entry.id);
    }
    const label = formatDay(entry.entry_date);
    return (
      <tr key={entry.id} className="border-t border-line">
        <td className={`${CELL} whitespace-nowrap font-semibold text-forest`}>
          <time dateTime={entry.entry_date}>
            <span className="sm:hidden">
              {formatDay(entry.entry_date, SHORT_DAY)}
            </span>
            <span className="hidden sm:inline">{label}</span>
          </time>
        </td>
        <td
          className={`${CELL} whitespace-pre-wrap break-words text-ink [overflow-wrap:anywhere]`}
        >
          {entry.body}
        </td>
        {editable ? (
          <td className="px-1 py-1 align-top sm:px-2">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => open({ kind: "edit", id: entry.id }, entry)}
                // One form at a time, so an open draft is never thrown away.
                disabled={pending || editing !== null}
                aria-label={`Edit the entry of ${label}`}
                className={`${ICON_BUTTON} hover:text-forest`}
              >
                <Pencil aria-hidden="true" className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => erase(entry)}
                disabled={pending || editing !== null}
                aria-label={`Delete the entry of ${label}`}
                className={`${ICON_BUTTON} hover:text-red-700`}
              >
                <Trash2 aria-hidden="true" className="size-4" />
              </button>
            </div>
          </td>
        ) : null}
      </tr>
    );
  }

  // A band across the whole table naming the group below it.
  function group(title: string, rows: readonly LogEntry[]): ReactNode {
    return (
      <tbody>
        <tr className="border-t border-line bg-background">
          <th
            scope="colgroup"
            colSpan={columns}
            className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted sm:px-4"
          >
            {title}
          </th>
        </tr>
        {rows.map(row)}
      </tbody>
    );
  }

  const writingNew = editable && editing?.kind === "new";
  const grouped = upcoming.length > 0;

  return (
    <section aria-labelledby="log-heading" className="grid gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="log-heading" className="text-lg font-semibold text-forest">
          My log
        </h2>
        <p className="text-sm text-muted">Only you can see this.</p>
        {editable ? (
          <button
            type="button"
            onClick={() => open({ kind: "new" })}
            disabled={pending || editing !== null}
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

      {error ? (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
        <table className="w-full table-fixed border-collapse text-sm">
          <caption className="sr-only">
            Your private notes and reminders on this request
          </caption>
          <colgroup>
            <col className="w-24 sm:w-36" />
            <col />
            {editable ? <col className="w-24 sm:w-28" /> : null}
          </colgroup>
          <thead>
            <tr className="text-left text-xs font-semibold uppercase tracking-wide text-muted">
              <th scope="col" className="px-3 py-2 sm:px-4">
                Date
              </th>
              <th scope="col" className="px-3 py-2 sm:px-4">
                Note
              </th>
              {editable ? (
                <th scope="col" className="px-3 py-2">
                  <span className="sr-only">Actions</span>
                </th>
              ) : null}
            </tr>
          </thead>
          {writingNew ? <tbody>{editRow("new")}</tbody> : null}
          {entries.length === 0 && !writingNew ? (
            <tbody>
              <tr className="border-t border-line">
                <td colSpan={columns} className={`${CELL} text-muted`}>
                  {editable
                    ? "Nothing here yet. Notes and reminders you add stay private."
                    : "You kept no notes on this request."}
                </td>
              </tr>
            </tbody>
          ) : null}
          {grouped ? group("Upcoming", upcoming) : null}
          {grouped && past.length > 0 ? group("Earlier", past) : null}
          {!grouped && past.length > 0 ? <tbody>{past.map(row)}</tbody> : null}
        </table>
      </div>

      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      />
    </section>
  );
}
