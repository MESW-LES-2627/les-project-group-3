// US-38: the private log each side keeps on a conversation. Types, the same text
// rules as the backend, and how the page groups the entries. Who may read or change
// a log, and when, is the backend's.

export const LOG_ENTRY_MAX = 2000;

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type LogEntry = {
  id: string;
  entry_date: string; // "YYYY-MM-DD", the day the note is about
  body: string;
  created_at: string;
  updated_at: string;
};

export function isLogEntry(value: unknown): value is LogEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === "string" &&
    typeof entry.entry_date === "string" &&
    DAY_PATTERN.test(entry.entry_date) &&
    typeof entry.body === "string" &&
    typeof entry.created_at === "string" &&
    typeof entry.updated_at === "string"
  );
}

// A real calendar day: "2026-02-30" has the right shape but is not one.
export function isDay(value: string): boolean {
  if (!DAY_PATTERN.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
  );
}

// The same rules as the backend, so the person sees the problem before saving.
export function logProblem(body: string): "blank" | "too-long" | null {
  const trimmed = body.trim();
  if (trimmed.length === 0) {
    return "blank";
  }
  return trimmed.length > LOG_ENTRY_MAX ? "too-long" : null;
}

// Today in the person's own time zone, as the date input writes it. It decides what
// is still upcoming, so it must be the browser's day, not the server's (UTC).
export function localToday(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function byCreation(a: LogEntry, b: LogEntry): number {
  return Date.parse(a.created_at) - Date.parse(b.created_at);
}

// Reminders (a day after today) first, the nearest on top; then everything else,
// the latest day on top. "YYYY-MM-DD" strings compare in date order. An entry
// leaves "upcoming" by itself once its day comes.
export function groupLog(
  entries: readonly LogEntry[],
  today: string,
): { upcoming: LogEntry[]; past: LogEntry[] } {
  const upcoming = entries
    .filter((entry) => entry.entry_date > today)
    .sort(
      (a, b) =>
        a.entry_date.localeCompare(b.entry_date) || byCreation(a, b),
    );
  const past = entries
    .filter((entry) => entry.entry_date <= today)
    .sort(
      (a, b) =>
        b.entry_date.localeCompare(a.entry_date) || byCreation(b, a),
    );
  return { upcoming, past };
}

export type LogProblem =
  | "blank"
  | "too-long"
  | "bad-date"
  | "not-found"
  | "closed"
  | "unavailable";

export const LOG_MESSAGES: Record<LogProblem, string> = {
  blank: "Write something first.",
  "too-long": `An entry can have at most ${LOG_ENTRY_MAX} characters.`,
  "bad-date": "Choose a valid date.",
  "not-found": "This entry could not be found.",
  closed: "This request has ended. Your log can no longer be changed.",
  unavailable: "We could not save that right now. Please try again.",
};

export type LogOutcome =
  | { ok: true }
  | { ok: false; problem: LogProblem; message: string };

export type LogResult =
  | { kind: "ok"; entries: LogEntry[] }
  | { kind: "not-found" }
  | { kind: "unavailable" };

export type AddLogEntryAction = (
  applicationId: string,
  entryDate: string,
  body: string,
) => Promise<LogOutcome>;

export type EditLogEntryAction = (
  applicationId: string,
  entryId: string,
  entryDate: string,
  body: string,
) => Promise<LogOutcome>;

export type DeleteLogEntryAction = (
  applicationId: string,
  entryId: string,
) => Promise<LogOutcome>;
