import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import {
  ReportReview,
  ReportsLoading,
  type AdminReportsTab,
} from "@/components/admin-reports/report-review";
import { auth } from "@/lib/auth";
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

export const metadata: Metadata = {
  title: "Admin reports | Patas",
};

function requestedTab(value: string | string[] | undefined): AdminReportsTab {
  const tab = Array.isArray(value) ? value[0] : value;
  return tab === "requests" || tab === "messages" ? tab : "listings";
}

function requestedReport(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

type ReportsResult =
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

async function loadReports(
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
      const selectedReport = reportId
        ? await getAdminMessageReport(reportId, token)
        : undefined;
      return { kind: "messages", reports, selectedReport };
    }
    if (tab === "listings") {
      const reports = await getAdminListingReports(token);
      const selectedReport = reportId
        ? await getAdminListingReport(reportId, token)
        : undefined;
      return { kind: "listings", reports, selectedReport };
    }

    const reports = await getAdminRequestReports(token);
    const selectedReport = reportId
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

async function ReportsContent({
  tab,
  reportId,
}: {
  tab: AdminReportsTab;
  reportId?: string;
}) {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) {
    redirect("/login");
  }

  const { token } = await auth.api.getToken({ headers: requestHeaders });
  const result = await loadReports(tab, reportId, token);
  if (result.kind === "unauthorized") {
    return <ReportReview tab={tab} unauthorized />;
  }
  if (result.kind === "error") {
    return <ReportReview tab={tab} error={result.message} />;
  }
  if (result.kind === "messages") {
    return (
      <ReportReview
        tab={tab}
        messages={result.reports}
        selectedMessage={result.selectedReport}
      />
    );
  }
  if (result.kind === "listings") {
    return (
      <ReportReview
        tab={tab}
        listings={result.reports}
        selectedListing={result.selectedReport}
      />
    );
  }
  return (
    <ReportReview
      tab={tab}
      requests={result.reports}
      selectedRequest={result.selectedReport}
    />
  );
}

async function AdminReportsPageContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const tab = requestedTab(params.tab);

  return (
    <Suspense fallback={<ReportsLoading tab={tab} />}>
      <ReportsContent tab={tab} reportId={requestedReport(params.report)} />
    </Suspense>
  );
}

export default function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-10 max-w-2xl">
        <h1 className="text-3xl font-semibold text-forest sm:text-4xl">
          Pending reports
        </h1>
        <p className="mt-3 text-base leading-7 text-muted">
          Review reports submitted by the Patas community.
        </p>
      </header>
      <Suspense fallback={<ReportsLoading tab="listings" />}>
        <AdminReportsPageContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
