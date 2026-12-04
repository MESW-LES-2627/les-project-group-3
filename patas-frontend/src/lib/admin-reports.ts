import {
  AdminReportsApiError,
  getAdminListingReport,
  getAdminListingReports,
  getAdminMessageReport,
  getAdminMessageReports,
  getAdminRequestReport,
  getAdminRequestReports,
  getPlatformAdminStatus,
} from "@/lib/reports-api";

import type { AdminReportsTab } from "@/components/admin-reports/report-review";

export type ReportsResult =
  | { kind: "unauthorized" }
  | { kind: "error"; message: string }
  | {
      kind: "messages";
      reports: Awaited<ReturnType<typeof getAdminMessageReports>>;
      selectedReport?: Awaited<ReturnType<typeof getAdminMessageReport>>;
    }
  | {
      kind: "listings";
      reports: Awaited<ReturnType<typeof getAdminListingReports>>;
      selectedReport?: Awaited<ReturnType<typeof getAdminListingReport>>;
    }
  | {
      kind: "requests";
      reports: Awaited<ReturnType<typeof getAdminRequestReports>>;
      selectedReport?: Awaited<ReturnType<typeof getAdminRequestReport>>;
    };

export async function loadAdminReports(
  tab: AdminReportsTab,
  reportId: string | undefined,
  token: string,
): Promise<ReportsResult> {
  try {
    if (!(await getPlatformAdminStatus(token))) {
      return { kind: "unauthorized" };
    }
    if (tab === "messages") {
      const reports = await getAdminMessageReports(token);
      const selectedReport =
        reportId && reports.some((report) => report.id === reportId)
        ? await getAdminMessageReport(reportId, token)
        : undefined;
      return { kind: "messages", reports, selectedReport };
    }
    if (tab === "listings") {
      const reports = await getAdminListingReports(token);
      const selectedReport =
        reportId && reports.some((report) => report.id === reportId)
        ? await getAdminListingReport(reportId, token)
        : undefined;
      return { kind: "listings", reports, selectedReport };
    }

    const reports = await getAdminRequestReports(token);
    const selectedReport =
      reportId && reports.some((report) => report.id === reportId)
      ? await getAdminRequestReport(reportId, token)
      : undefined;
    return { kind: "requests", reports, selectedReport };
  } catch (error) {
    if (error instanceof AdminReportsApiError && error.status === 403) {
      return { kind: "unauthorized" };
    }
    return {
      kind: "error",
      message:
        error instanceof Error
          ? error.message
          : "Unable to load reports. Please try again.",
    };
  }
}
