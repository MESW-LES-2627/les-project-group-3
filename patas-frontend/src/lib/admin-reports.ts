import {
  AdminReportsApiError,
  getAdminListingReport,
  getAdminListingReports,
  getAdminMessageReport,
  getAdminMessageReports,
  getAdminRequestReport,
  getAdminRequestReports,
  getAdminUserReportCounts,
  getPlatformAdminStatus,
  type AdminUserReportCounts,
} from "@/lib/reports-api";

import type { AdminReportsTab } from "@/components/admin-reports/report-review";

export type ReportsResult =
  | { kind: "unauthorized" }
  | { kind: "error"; message: string }
  | {
      kind: "messages";
      reports: Awaited<ReturnType<typeof getAdminMessageReports>>;
      selectedReport?: Awaited<ReturnType<typeof getAdminMessageReport>>;
      reportedUserCounts?: AdminUserReportCounts;
    }
  | {
      kind: "listings";
      reports: Awaited<ReturnType<typeof getAdminListingReports>>;
      selectedReport?: Awaited<ReturnType<typeof getAdminListingReport>>;
      reportedUserCounts?: AdminUserReportCounts;
    }
  | {
      kind: "requests";
      reports: Awaited<ReturnType<typeof getAdminRequestReports>>;
      selectedReport?: Awaited<ReturnType<typeof getAdminRequestReport>>;
      reportedUserCounts?: AdminUserReportCounts;
    };

async function loadSelectedWithCounts<
  TSummary extends { id: string },
  TDetail extends { reported_user: { id: string } },
>(
  reports: TSummary[],
  reportId: string | undefined,
  loadDetail: (id: string, token: string) => Promise<TDetail>,
  token: string,
): Promise<{
  selectedReport?: TDetail;
  reportedUserCounts?: AdminUserReportCounts;
}> {
  if (!reportId || !reports.some((report) => report.id === reportId)) {
    return { selectedReport: undefined };
  }
  const selectedReport = await loadDetail(reportId, token);
  const reportedUserCounts = await getAdminUserReportCounts(
    selectedReport.reported_user.id,
    token,
  );
  return { selectedReport, reportedUserCounts };
}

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
      const selected = await loadSelectedWithCounts(
        reports,
        reportId,
        getAdminMessageReport,
        token,
      );
      return { kind: "messages", reports, ...selected };
    }
    if (tab === "listings") {
      const reports = await getAdminListingReports(token);
      const selected = await loadSelectedWithCounts(
        reports,
        reportId,
        getAdminListingReport,
        token,
      );
      return { kind: "listings", reports, ...selected };
    }

    const reports = await getAdminRequestReports(token);
    const selected = await loadSelectedWithCounts(
      reports,
      reportId,
      getAdminRequestReport,
      token,
    );
    return { kind: "requests", reports, ...selected };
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
