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

export type AdminReportUser = {
  id: string;
  display_name: string;
  username: string | null;
};

export type AdminUserReportCounts = {
  user_id: string;
  total: number;
  pending: number;
  resolved: number;
  dismissed: number;
};

export type AdminReportSummary = {
  id: string;
  reason: string;
  created_at: string;
  reporter: {
    id: string;
    display_name: string;
    username: string;
  };
};

export type AdminListingReportSummary = AdminReportSummary & {
  animal_id: string;
  animal_name: string;
};

export type AdminListingReportDetail = AdminListingReportSummary & {
  reported_user: AdminReportUser;
  special_care_notes: string | null;
  other_details: string | null;
  photo_urls: string[];
};

export type AdminListingRemoval = {
  animal_id: string;
  is_removed_by_admin: true;
  admin_removal_reason: string;
};

export type AdminRequestRemoval = {
  application_id: string;
  is_removed_by_admin: true;
  admin_removal_reason: string;
  status: string;
};

export type AdminUserSuspension = {
  user_id: string;
  is_suspended: true;
};

export type AdminRequestReport = AdminReportSummary & {
  reported_user: AdminReportUser;
  applicant_note: string | null;
  owner_note: string | null;
  animal_name: string;
  application_status: string;
};

export type AdminMessageReportSummary = AdminReportSummary & {
  animal_name: string;
};

type AdminConversationMessageMetadata = {
  id: string;
  sender: {
    id: string;
    display_name: string;
    username: string;
  };
  sent_at: string;
  file_name: string | null;
  file_size: number | null;
  content_type: string | null;
};

export type AdminConversationMessage =
  | (AdminConversationMessageMetadata & {
      kind: "text";
      body: string;
      attachment_url: null;
    })
  | (AdminConversationMessageMetadata & {
      kind: "photo";
      body: null;
      attachment_url: string;
    })
  | (AdminConversationMessageMetadata & {
      kind: "document";
      body: null;
      attachment_url: string;
    });

export type AdminMessageReportDetail = AdminMessageReportSummary & {
  reported_user: AdminReportUser;
  messages: AdminConversationMessage[];
};

export class AdminReportsApiError extends Error {
  constructor(
    readonly status: number,
    action: string,
    // The backend's own reason, when it sends one the admin can act on (a 422).
    readonly detail?: string,
  ) {
    super(`Unable to ${action}: backend returned ${status}`);
    this.name = "AdminReportsApiError";
  }
}

// FastAPI puts the reason of an HTTPException in "detail"; anything else is ignored.
async function errorDetail(response: Response): Promise<string | undefined> {
  try {
    const payload: unknown = await response.json();
    return isRecord(payload) && typeof payload.detail === "string"
      ? payload.detail
      : undefined;
  } catch {
    return undefined;
  }
}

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
  if (response.status === 429) {
    return failure("rate-limited");
  }
  return failure("unavailable");
}

export async function getActiveReportTargets(): Promise<ReportTarget[]> {
  const token = await bearerToken();
  try {
    const response = await fetch(`${backendUrl()}/me/reports/active`, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      return [];
    }

    const payload: unknown = await response.json();
    return isActiveReportTargets(payload) ? payload : [];
  } catch {
    return [];
  }
}

export async function getPlatformAdminStatus(token: string): Promise<boolean> {
  let response: Response;
  try {
    response = await fetch(`${backendUrl()}/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  } catch {
    throw new Error("Unable to verify platform admin status: service unavailable");
  }
  if (!response.ok) {
    throw new AdminReportsApiError(response.status, "verify platform admin status");
  }

  const payload: unknown = await response.json();
  if (
    !isRecord(payload) ||
    typeof payload.is_platform_admin !== "boolean"
  ) {
    throw new Error("Unable to verify platform admin status: invalid data");
  }
  return payload.is_platform_admin;
}

export async function getAdminListingReports(
  token?: string,
): Promise<AdminListingReportSummary[]> {
  return getAdminReportList(
    "/admin/reports/listings",
    isAdminListingReportSummary,
    "load listing reports",
    token,
  );
}

export async function getAdminListingReport(
  reportId: string,
  token?: string,
): Promise<AdminListingReportDetail> {
  return getAdminReportDetail(
    `/admin/reports/listings/${encodeURIComponent(reportId)}`,
    isAdminListingReportDetail,
    "load listing report",
    token,
  );
}

export async function removeAdminListing(
  reportId: string,
  reason: string,
): Promise<AdminListingRemoval> {
  if (!UUID_PATTERN.test(reportId)) {
    throw new Error("Unable to remove listing: invalid report ID");
  }
  if (!reason.trim()) {
    throw new Error("Unable to remove listing: the reason must not be blank");
  }

  let response: Response;
  try {
    response = await fetch(
      `${backendUrl()}/admin/reports/listings/${encodeURIComponent(reportId)}/remove`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${await bearerToken()}`,
          "Content-Type": "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({ reason: reason.trim() }),
      },
    );
  } catch {
    throw new Error("Unable to remove listing: service unavailable");
  }
  if (!response.ok) {
    throw new AdminReportsApiError(
      response.status,
      "remove listing",
      await errorDetail(response),
    );
  }

  const payload: unknown = await response.json();
  if (
    !isRecord(payload) ||
    typeof payload.animal_id !== "string" ||
    payload.is_removed_by_admin !== true ||
    typeof payload.admin_removal_reason !== "string"
  ) {
    throw new Error("Unable to remove listing: invalid data");
  }
  return {
    animal_id: payload.animal_id,
    is_removed_by_admin: true,
    admin_removal_reason: payload.admin_removal_reason,
  };
}

async function dismissAdminReportByCategory(
  category: "listings" | "requests" | "messages",
  reportId: string,
): Promise<void> {
  if (!UUID_PATTERN.test(reportId)) {
    throw new Error("Unable to dismiss report: invalid report ID");
  }

  let response: Response;
  try {
    response = await fetch(
      `${backendUrl()}/admin/reports/${category}/${encodeURIComponent(reportId)}/dismiss`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${await bearerToken()}` },
        cache: "no-store",
      },
    );
  } catch {
    throw new Error("Unable to dismiss report: service unavailable");
  }
  if (response.status !== 204) {
    throw new AdminReportsApiError(response.status, "dismiss report");
  }
}

export async function dismissAdminListingReport(
  reportId: string,
): Promise<void> {
  return dismissAdminReportByCategory("listings", reportId);
}

export async function dismissAdminRequestReport(
  reportId: string,
): Promise<void> {
  return dismissAdminReportByCategory("requests", reportId);
}

export async function dismissAdminMessageReport(
  reportId: string,
): Promise<void> {
  return dismissAdminReportByCategory("messages", reportId);
}

async function removeAdminRequestByCategory(
  category: "requests" | "messages",
  reportId: string,
  reason: string,
): Promise<AdminRequestRemoval> {
  if (!UUID_PATTERN.test(reportId)) {
    throw new Error("Unable to remove request: invalid report ID");
  }
  if (!reason.trim()) {
    throw new Error("Unable to remove request: the reason must not be blank");
  }

  let response: Response;
  try {
    response = await fetch(
      `${backendUrl()}/admin/reports/${category}/${encodeURIComponent(reportId)}/remove`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${await bearerToken()}`,
          "Content-Type": "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({ reason: reason.trim() }),
      },
    );
  } catch {
    throw new Error("Unable to remove request: service unavailable");
  }
  if (!response.ok) {
    throw new AdminReportsApiError(
      response.status,
      "remove request",
      await errorDetail(response),
    );
  }

  const payload: unknown = await response.json();
  if (
    !isRecord(payload) ||
    typeof payload.application_id !== "string" ||
    payload.is_removed_by_admin !== true ||
    typeof payload.admin_removal_reason !== "string" ||
    typeof payload.status !== "string"
  ) {
    throw new Error("Unable to remove request: invalid data");
  }
  return {
    application_id: payload.application_id,
    is_removed_by_admin: true,
    admin_removal_reason: payload.admin_removal_reason,
    status: payload.status,
  };
}

export async function removeAdminRequest(
  reportId: string,
  reason: string,
): Promise<AdminRequestRemoval> {
  return removeAdminRequestByCategory("requests", reportId, reason);
}

export async function removeAdminMessageRequest(
  reportId: string,
  reason: string,
): Promise<AdminRequestRemoval> {
  return removeAdminRequestByCategory("messages", reportId, reason);
}

export async function getAdminRequestReports(
  token?: string,
): Promise<AdminRequestReport[]> {
  return getAdminReportList(
    "/admin/reports/requests",
    isAdminRequestReport,
    "load request reports",
    token,
  );
}

export async function getAdminRequestReport(
  reportId: string,
  token?: string,
): Promise<AdminRequestReport> {
  return getAdminReportDetail(
    `/admin/reports/requests/${encodeURIComponent(reportId)}`,
    isAdminRequestReport,
    "load request report",
    token,
  );
}

export async function getAdminMessageReports(
  token?: string,
): Promise<AdminMessageReportSummary[]> {
  return getAdminReportList(
    "/admin/reports/messages",
    isAdminMessageReportSummary,
    "load message reports",
    token,
  );
}

export async function getAdminMessageReport(
  reportId: string,
  token?: string,
): Promise<AdminMessageReportDetail> {
  return getAdminReportDetail(
    `/admin/reports/messages/${encodeURIComponent(reportId)}`,
    isAdminMessageReportDetail,
    "load message report",
    token,
  );
}

export async function getAdminUserReportCounts(
  userId: string,
  token?: string,
): Promise<AdminUserReportCounts> {
  if (!UUID_PATTERN.test(userId)) {
    throw new Error("Unable to load user report counts: invalid user ID");
  }
  return getAdminReportDetail(
    `/admin/users/${encodeURIComponent(userId)}/report-counts`,
    isAdminUserReportCounts,
    "load user report counts",
    token,
  );
}

export async function suspendAdminUser(
  userId: string,
): Promise<AdminUserSuspension> {
  if (!UUID_PATTERN.test(userId)) {
    throw new Error("Unable to suspend user: invalid user ID");
  }

  let response: Response;
  try {
    response = await fetch(
      `${backendUrl()}/admin/users/${encodeURIComponent(userId)}/suspend`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${await bearerToken()}` },
        cache: "no-store",
      },
    );
  } catch {
    throw new Error("Unable to suspend user: service unavailable");
  }
  if (!response.ok) {
    throw new AdminReportsApiError(
      response.status,
      "suspend user",
      await errorDetail(response),
    );
  }

  const payload: unknown = await response.json();
  if (
    !isRecord(payload) ||
    typeof payload.user_id !== "string" ||
    payload.is_suspended !== true
  ) {
    throw new Error("Unable to suspend user: invalid data");
  }
  return {
    user_id: payload.user_id,
    is_suspended: true,
  };
}

export async function getAdminMessageAttachment(
  attachmentUrl: string,
  token?: string,
): Promise<Response> {
  if (!isAdminMessageAttachmentUrl(attachmentUrl)) {
    throw new Error("Unable to load message attachment: invalid URL");
  }

  let response: Response;
  try {
    response = await fetch(`${backendUrl()}${attachmentUrl}`, {
      headers: { Authorization: `Bearer ${token ?? (await bearerToken())}` },
      cache: "no-store",
    });
  } catch {
    throw new Error("Unable to load message attachment: service unavailable");
  }
  return response;
}

async function getAdminReportList<T>(
  path: string,
  isExpected: (value: unknown) => value is T,
  action: string,
  token?: string,
): Promise<T[]> {
  const payload = await getAdminReportsJson(path, action, token);
  if (!Array.isArray(payload) || !payload.every(isExpected)) {
    throw new Error(`Unable to ${action}: invalid data`);
  }
  return payload;
}

async function getAdminReportDetail<T>(
  path: string,
  isExpected: (value: unknown) => value is T,
  action: string,
  token?: string,
): Promise<T> {
  const payload = await getAdminReportsJson(path, action, token);
  if (!isExpected(payload)) {
    throw new Error(`Unable to ${action}: invalid data`);
  }
  return payload;
}

async function getAdminReportsJson(
  path: string,
  action: string,
  token?: string,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${backendUrl()}${path}`, {
      headers: { Authorization: `Bearer ${token ?? (await bearerToken())}` },
      cache: "no-store",
    });
  } catch {
    throw new Error(`Unable to ${action}: service unavailable`);
  }
  if (!response.ok) {
    throw new AdminReportsApiError(response.status, action);
  }
  return response.json();
}

function isAdminReportSummary(
  value: unknown,
): value is AdminReportSummary & Record<string, unknown> {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.reason === "string" &&
    typeof value.created_at === "string" &&
    isRecord(value.reporter) &&
    typeof value.reporter.id === "string" &&
    typeof value.reporter.display_name === "string" &&
    typeof value.reporter.username === "string" &&
    !("email" in value.reporter)
  );
}

function isAdminListingReportSummary(
  value: unknown,
): value is AdminListingReportSummary & Record<string, unknown> {
  return (
    isAdminReportSummary(value) &&
    typeof value.animal_id === "string" &&
    typeof value.animal_name === "string"
  );
}

function isAdminReportUser(value: unknown): value is AdminReportUser {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.display_name === "string" &&
    (typeof value.username === "string" || value.username === null) &&
    !("email" in value)
  );
}

function isAdminUserReportCounts(
  value: unknown,
): value is AdminUserReportCounts {
  return (
    isRecord(value) &&
    typeof value.user_id === "string" &&
    typeof value.total === "number" &&
    typeof value.pending === "number" &&
    typeof value.resolved === "number" &&
    typeof value.dismissed === "number"
  );
}

function isAdminListingReportDetail(
  value: unknown,
): value is AdminListingReportDetail {
  return (
    isAdminListingReportSummary(value) &&
    isAdminReportUser(value.reported_user) &&
    (typeof value.special_care_notes === "string" ||
      value.special_care_notes === null) &&
    (typeof value.other_details === "string" || value.other_details === null) &&
    Array.isArray(value.photo_urls) &&
    value.photo_urls.every((url: unknown) => typeof url === "string")
  );
}

function isAdminRequestReport(value: unknown): value is AdminRequestReport {
  return (
    isAdminReportSummary(value) &&
    isAdminReportUser(value.reported_user) &&
    (typeof value.applicant_note === "string" || value.applicant_note === null) &&
    (typeof value.owner_note === "string" || value.owner_note === null) &&
    typeof value.animal_name === "string" &&
    typeof value.application_status === "string"
  );
}

function isAdminMessageReportSummary(
  value: unknown,
): value is AdminMessageReportSummary & Record<string, unknown> {
  return (
    isAdminReportSummary(value) &&
    typeof value.animal_name === "string"
  );
}

function isAdminMessageReportDetail(
  value: unknown,
): value is AdminMessageReportDetail {
  return (
    isAdminMessageReportSummary(value) &&
    isAdminReportUser(value.reported_user) &&
    Array.isArray(value.messages) &&
    value.messages.every(isAdminConversationMessage)
  );
}

function isAdminConversationMessage(
  value: unknown,
): value is AdminConversationMessage {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    (value.kind !== "text" &&
      value.kind !== "photo" &&
      value.kind !== "document") ||
    typeof value.sent_at !== "string" ||
    !isRecord(value.sender) ||
    typeof value.sender.id !== "string" ||
    typeof value.sender.display_name !== "string" ||
    typeof value.sender.username !== "string" ||
    "email" in value.sender ||
    !(typeof value.file_name === "string" || value.file_name === null) ||
    !(typeof value.file_size === "number" || value.file_size === null) ||
    !(typeof value.content_type === "string" || value.content_type === null)
  ) {
    return false;
  }

  if (value.kind === "text") {
    return (
      typeof value.body === "string" &&
      value.attachment_url === null
    );
  }
  return (
    value.body === null &&
    typeof value.attachment_url === "string" &&
    isAdminMessageAttachmentUrl(value.attachment_url)
  );
}

function isAdminMessageAttachmentUrl(value: string): boolean {
  return /^\/admin\/reports\/messages\/[^/]+\/files\/[^/]+$/.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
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
