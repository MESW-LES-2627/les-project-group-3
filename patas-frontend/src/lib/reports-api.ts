// Server-side only: reports are submitted to FastAPI with the signed-in user's
// token, like the other domain endpoints (ADR 0005).
import { UUID_PATTERN } from "@/lib/adoption-api";
import { backendUrl } from "@/lib/backend";
import { bearerToken } from "@/lib/matchmaker-api";
import {
  isReportRecord,
  REPORT_MESSAGES,
  type ReportOutcome,
  type ReportTarget,
  type ReportTargetType,
} from "@/lib/reporting";

const TARGET_FIELDS = {
  animal: "reported_animal_id",
  request: "reported_request_id",
  conversation: "reported_conversation_id",
} as const satisfies Record<ReportTargetType, string>;

function failure(problem: keyof typeof REPORT_MESSAGES): ReportOutcome {
  return { ok: false, problem, message: REPORT_MESSAGES[problem] };
}

export async function submitReport(
  target: ReportTarget,
  reason: string,
): Promise<ReportOutcome> {
  if (!UUID_PATTERN.test(target.id)) {
    return failure("not-found");
  }
  if (!reason.trim()) {
    return failure("invalid-reason");
  }

  const token = await bearerToken();
  let response: Response;
  try {
    response = await fetch(`${backendUrl()}/reports`, {
      method: "POST",
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        reason: reason.trim(),
        [TARGET_FIELDS[target.type]]: target.id,
      }),
    });
  } catch {
    return failure("unavailable");
  }

  if (response.status === 201) {
    try {
      const payload: unknown = await response.json();
      return isReportRecord(payload) ? { ok: true } : failure("unavailable");
    } catch {
      return failure("unavailable");
    }
  }
  if (response.status === 404) {
    return failure("not-found");
  }
  if (response.status === 409) {
    return failure("already-reported");
  }
  if (response.status === 422) {
    return failure("invalid-reason");
  }
  return failure("unavailable");
}

export async function getActiveReportTargets(): Promise<ReportTarget[]> {
  const token = await bearerToken();
  let response: Response;
  try {
    response = await fetch(`${backendUrl()}/me/reports/active`, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new Error("Unable to load active reports: service unavailable");
  }
  if (!response.ok) {
    throw new Error(
      `Unable to load active reports: backend returned ${response.status}`,
    );
  }

  const payload: unknown = await response.json();
  if (!isActiveReportTargets(payload)) {
    throw new Error("Unable to load active reports: invalid data");
  }
  return payload;
}

function isActiveReportTargets(value: unknown): value is ReportTarget[] {
  return (
    Array.isArray(value) &&
    value.every(
      (target) =>
        typeof target === "object" &&
        target !== null &&
        (target.type === "animal" ||
          target.type === "request" ||
          target.type === "conversation") &&
        typeof target.id === "string" &&
        UUID_PATTERN.test(target.id),
    )
  );
}
