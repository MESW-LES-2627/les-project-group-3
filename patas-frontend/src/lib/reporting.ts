export type ReportTargetType = "animal" | "request" | "conversation";

export type ReportTarget = {
  type: ReportTargetType;
  id: string;
};

export function isTargetActivelyReported(
  targets: readonly ReportTarget[],
  target: ReportTarget,
): boolean {
  return targets.some(
    (reported) => reported.type === target.type && reported.id === target.id,
  );
}

export type ReportRecord = {
  id: string;
  reporter_id: string;
  reason: string;
  reported_animal_id: string | null;
  reported_request_id: string | null;
  reported_conversation_id: string | null;
  status: "pending" | "under_review" | "resolved";
  created_at: string;
};

export type ReportProblem =
  | "invalid-reason"
  | "already-reported"
  | "not-found"
  | "rate-limited"
  | "unavailable";

export type ReportOutcome =
  | { ok: true }
  | { ok: false; problem: ReportProblem; message: string };

export type ReportAction = (
  target: ReportTarget,
  reason: string,
) => Promise<ReportOutcome>;

export const REPORT_MESSAGES: Record<ReportProblem, string> = {
  "invalid-reason": "Please describe why you are reporting this.",
  "already-reported":
    "You already have an active report for this item. We will review it.",
  "not-found": "This item is no longer available to report.",
  "rate-limited":
    "Too many reports sent. Please wait a moment and try again.",
  unavailable: "We could not submit your report right now. Please try again.",
};

export function reportReasonIsValid(reason: string): boolean {
  return reason.trim().length > 0;
}

export function isReportRecord(value: unknown): value is ReportRecord {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const report = value as Record<string, unknown>;
  return (
    typeof report.id === "string" &&
    typeof report.reporter_id === "string" &&
    typeof report.reason === "string" &&
    (report.reported_animal_id === null ||
      typeof report.reported_animal_id === "string") &&
    (report.reported_request_id === null ||
      typeof report.reported_request_id === "string") &&
    (report.reported_conversation_id === null ||
      typeof report.reported_conversation_id === "string") &&
    (report.status === "pending" ||
      report.status === "under_review" ||
      report.status === "resolved") &&
    typeof report.created_at === "string"
  );
}
