import { describe, expect, it } from "vitest";

import {
  isReportRecord,
  isTargetActivelyReported,
  reportReasonIsValid,
  type ReportRecord,
  type ReportTarget,
} from "@/lib/reporting";

const animal: ReportTarget = {
  type: "animal",
  id: "animal-id",
};

const record: ReportRecord = {
  id: "report-id",
  reporter_id: "reporter-id",
  reason: "Unsafe care",
  reported_animal_id: animal.id,
  reported_request_id: null,
  reported_conversation_id: null,
  status: "pending",
  created_at: "2026-12-02T10:00:00Z",
};

describe("reporting helpers", () => {
  it("matches active reports by both target type and id", () => {
    expect(isTargetActivelyReported([animal], animal)).toBe(true);
    expect(
      isTargetActivelyReported([animal], { type: "request", id: animal.id }),
    ).toBe(false);
    expect(
      isTargetActivelyReported([animal], { type: "animal", id: "another-id" }),
    ).toBe(false);
  });

  it("accepts nonblank reasons only", () => {
    expect(reportReasonIsValid("Unsafe care")).toBe(true);
    expect(reportReasonIsValid(" \t ")).toBe(false);
  });

  it("validates report records and rejects null or malformed values", () => {
    expect(isReportRecord(record)).toBe(true);
    expect(isReportRecord(null)).toBe(false);
    expect(isReportRecord({ ...record, status: "unknown" })).toBe(false);
  });
});
