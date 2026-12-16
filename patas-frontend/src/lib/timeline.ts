// US-26: the append-only timeline of an adoption request.

export const TIMELINE_ENTRY_KINDS = [
  "request_sent",
  "request_accepted",
  "request_declined",
  "request_withdrawn",
  "handover_confirmed",
  "request_adopted",
  "request_closed",
] as const;

export type TimelineEntryKind = (typeof TIMELINE_ENTRY_KINDS)[number];

export const TIMELINE_ACTOR_ROLES = [
  "applicant",
  "owner",
  "system",
  "admin",
] as const;

export type TimelineActorRole = (typeof TIMELINE_ACTOR_ROLES)[number];

export type TimelineEntry = {
  id: string;
  kind: TimelineEntryKind;
  actor_role: TimelineActorRole | null;
  note: string | null;
  created_at: string;
};

export type TimelineResult =
  | { kind: "ok"; entries: TimelineEntry[] }
  | { kind: "not-found" }
  | { kind: "unavailable" };

export type LoadTimelineAction = (
  applicationId: string,
) => Promise<TimelineResult>;

const KIND_SET = new Set<string>(TIMELINE_ENTRY_KINDS);
const ROLE_SET = new Set<string>(TIMELINE_ACTOR_ROLES);

export function isTimelineEntry(value: unknown): value is TimelineEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const e = value as Record<string, unknown>;
  return (
    typeof e.id === "string" &&
    typeof e.kind === "string" &&
    KIND_SET.has(e.kind) &&
    (e.actor_role === null ||
      (typeof e.actor_role === "string" && ROLE_SET.has(e.actor_role))) &&
    (e.note === null || typeof e.note === "string") &&
    typeof e.created_at === "string"
  );
}

export function timelineEntryLabel(entry: TimelineEntry): string {
  switch (entry.kind) {
    case "request_sent":
      return "Request sent";
    case "request_accepted":
      return "Request accepted";
    case "request_declined":
      return "Request declined";
    case "request_withdrawn":
      return "Request withdrawn";
    case "handover_confirmed":
      if (entry.actor_role === "owner") {
        return "Owner confirmed handover";
      }
      if (entry.actor_role === "applicant") {
        return "Applicant confirmed handover";
      }
      return "Handover confirmed";
    case "request_adopted":
      return "Adoption completed";
    case "request_closed":
      return entry.actor_role === "admin"
        ? "Request closed by administrator"
        : "Request closed";
  }
}

// Fixed locale and time zone: server and browser render the same text.
const TIMESTAMP = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "UTC",
});

export function formatTimelineTimestamp(iso: string): string {
  return TIMESTAMP.format(new Date(iso));
}

export function timelineRefreshKey(request: {
  status: string;
  owner_confirmed_at: string | null;
  applicant_confirmed_at: string | null;
}): string {
  return `${request.status}:${request.owner_confirmed_at ?? ""}:${request.applicant_confirmed_at ?? ""}`;
}
