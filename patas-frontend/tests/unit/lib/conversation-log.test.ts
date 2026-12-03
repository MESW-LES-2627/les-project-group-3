import { describe, expect, it } from "vitest";

import {
  LOG_ENTRY_MAX,
  groupLog,
  isDay,
  isLogEntry,
  localToday,
  logProblem,
  type LogEntry,
} from "@/lib/conversation-log";

function entry(id: string, day: string, created = "2026-11-20T10:00:00Z"): LogEntry {
  return {
    id,
    entry_date: day,
    body: `note ${id}`,
    created_at: created,
    updated_at: created,
  };
}

describe("groupLog", () => {
  it("keeps today's entry out of the upcoming ones, and tomorrow's in", () => {
    const { upcoming, past } = groupLog(
      [entry("today", "2026-12-02"), entry("tomorrow", "2026-12-03")],
      "2026-12-02",
    );

    expect(upcoming.map((e) => e.id)).toEqual(["tomorrow"]);
    expect(past.map((e) => e.id)).toEqual(["today"]);
  });

  it("puts the nearest reminder first and the latest past day first", () => {
    const { upcoming, past } = groupLog(
      [
        entry("far", "2027-01-15"),
        entry("old", "2026-11-01"),
        entry("near", "2026-12-06"),
        entry("recent", "2026-11-30"),
      ],
      "2026-12-02",
    );

    expect(upcoming.map((e) => e.id)).toEqual(["near", "far"]);
    expect(past.map((e) => e.id)).toEqual(["recent", "old"]);
  });

  it("orders across a year boundary", () => {
    const { upcoming, past } = groupLog(
      [entry("new-year", "2027-01-01"), entry("eve", "2026-12-31")],
      "2026-12-31",
    );

    expect(upcoming.map((e) => e.id)).toEqual(["new-year"]);
    expect(past.map((e) => e.id)).toEqual(["eve"]);
  });

  it("shows the newest of two notes on the same past day first", () => {
    const { past } = groupLog(
      [
        entry("first", "2026-11-30", "2026-11-30T09:00:00Z"),
        entry("second", "2026-11-30", "2026-11-30T18:00:00Z"),
      ],
      "2026-12-02",
    );

    expect(past.map((e) => e.id)).toEqual(["second", "first"]);
  });
});

describe("localToday", () => {
  it("is the person's own day, even late in the evening", () => {
    expect(localToday(new Date(2026, 11, 2, 23, 30))).toBe("2026-12-02");
    expect(localToday(new Date(2027, 0, 1, 0, 5))).toBe("2027-01-01");
  });
});

describe("logProblem", () => {
  it("refuses blank text and text over the limit, as the backend does", () => {
    expect(logProblem("   ")).toBe("blank");
    expect(logProblem("x".repeat(LOG_ENTRY_MAX))).toBeNull();
    expect(logProblem(` ${"x".repeat(LOG_ENTRY_MAX)} `)).toBeNull();
    expect(logProblem("x".repeat(LOG_ENTRY_MAX + 1))).toBe("too-long");
  });
});

describe("isDay and isLogEntry", () => {
  it("accepts only a YYYY-MM-DD day", () => {
    expect(isDay("2026-12-02")).toBe(true);
    expect(isDay("02/12/2026")).toBe(false);
    expect(isDay("2026-02-30")).toBe(false);
    expect(isDay("2028-02-29")).toBe(true);
    expect(isDay("")).toBe(false);
  });

  it("recognises an entry from the backend and nothing else", () => {
    expect(isLogEntry(entry("a", "2026-12-02"))).toBe(true);
    expect(isLogEntry({ ...entry("a", "2026-12-02"), body: null })).toBe(false);
    expect(isLogEntry(null)).toBe(false);
  });
});
