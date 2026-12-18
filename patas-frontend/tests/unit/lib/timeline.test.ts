import { describe, expect, it } from "vitest";

import {
  formatTimelineTimestamp,
  isTimelineEntry,
  timelineEntryLabel,
  type TimelineEntry,
} from "@/lib/timeline";

const BASE_ENTRY: TimelineEntry = {
  id: "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e",
  kind: "request_sent",
  actor_role: "applicant",
  note: "I have a quiet home.",
  created_at: "2026-12-16T14:30:00Z",
};

describe("isTimelineEntry", () => {
  it("accepts a valid timeline entry", () => {
    expect(isTimelineEntry(BASE_ENTRY)).toBe(true);
    expect(
      isTimelineEntry({
        ...BASE_ENTRY,
        kind: "request_withdrawn",
        actor_role: null,
        note: null,
      }),
    ).toBe(true);
  });

  it("rejects unknown kinds or malformed fields", () => {
    expect(isTimelineEntry(null)).toBe(false);
    expect(isTimelineEntry({ ...BASE_ENTRY, kind: "unknown_kind" })).toBe(false);
    expect(isTimelineEntry({ ...BASE_ENTRY, actor_role: "stranger" })).toBe(
      false,
    );
    expect(isTimelineEntry({ ...BASE_ENTRY, note: 123 })).toBe(false);
    expect(isTimelineEntry({ ...BASE_ENTRY, created_at: null })).toBe(false);
  });
});

describe("timelineEntryLabel", () => {
  it("formats each timeline kind clearly", () => {
    expect(timelineEntryLabel({ ...BASE_ENTRY, kind: "request_sent" })).toBe(
      "Request sent",
    );
    expect(
      timelineEntryLabel({ ...BASE_ENTRY, kind: "request_accepted" }),
    ).toBe("Request accepted");
    expect(
      timelineEntryLabel({ ...BASE_ENTRY, kind: "request_declined" }),
    ).toBe("Request declined");
    expect(
      timelineEntryLabel({ ...BASE_ENTRY, kind: "request_withdrawn" }),
    ).toBe("Request withdrawn");
    expect(
      timelineEntryLabel({
        ...BASE_ENTRY,
        kind: "handover_confirmed",
        actor_role: "applicant",
      }),
    ).toBe("Applicant confirmed handover");
    expect(
      timelineEntryLabel({
        ...BASE_ENTRY,
        kind: "handover_confirmed",
        actor_role: "owner",
      }),
    ).toBe("Owner confirmed handover");
    expect(
      timelineEntryLabel({
        ...BASE_ENTRY,
        kind: "handover_confirmed",
        actor_role: null,
      }),
    ).toBe("Handover confirmed");
    expect(
      timelineEntryLabel({ ...BASE_ENTRY, kind: "request_adopted" }),
    ).toBe("Adoption completed");
    expect(
      timelineEntryLabel({
        ...BASE_ENTRY,
        kind: "request_closed",
        actor_role: "system",
      }),
    ).toBe("Request closed");
    expect(
      timelineEntryLabel({
        ...BASE_ENTRY,
        kind: "request_closed",
        actor_role: "admin",
      }),
    ).toBe("Request closed by administrator");
  });
});

describe("formatTimelineTimestamp", () => {
  it("formats an ISO timestamp in UTC with date and time", () => {
    expect(formatTimelineTimestamp("2026-12-16T14:30:00Z")).toBe(
      "16 Dec 2026, 14:30",
    );
  });
});
