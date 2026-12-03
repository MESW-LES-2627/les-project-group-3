"use server";

import { UUID_PATTERN } from "@/lib/adoption-api";
import { REPORT_MESSAGES, type ReportTarget } from "@/lib/reporting";
import { submitReport } from "@/lib/reports-api";

function isReportTarget(value: unknown): value is ReportTarget {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const target = value as Record<string, unknown>;
  return (
    (target.type === "animal" ||
      target.type === "request" ||
      target.type === "conversation") &&
    typeof target.id === "string" &&
    UUID_PATTERN.test(target.id)
  );
}

export async function submitReportAction(
  target: unknown,
  reason: unknown,
) {
  if (!isReportTarget(target)) {
    return {
      ok: false as const,
      problem: "not-found" as const,
      message: REPORT_MESSAGES["not-found"],
    };
  }
  if (typeof reason !== "string" || !reason.trim()) {
    return {
      ok: false as const,
      problem: "invalid-reason" as const,
      message: REPORT_MESSAGES["invalid-reason"],
    };
  }
  return submitReport(target, reason);
}
