import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import {
  ReportReview,
  ReportsLoading,
  type AdminReportsTab,
} from "@/components/admin-reports/report-review";
import { PageBand, PageBody } from "@/components/ui/page-band";
import { auth } from "@/lib/auth";
import { loadAdminReports } from "@/lib/admin-reports";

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
  const result = await loadAdminReports(tab, reportId, token);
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
        reportedUserCounts={result.reportedUserCounts}
      />
    );
  }
  if (result.kind === "listings") {
    return (
      <ReportReview
        tab={tab}
        listings={result.reports}
        selectedListing={result.selectedReport}
        reportedUserCounts={result.reportedUserCounts}
      />
    );
  }
  return (
    <ReportReview
      tab={tab}
      requests={result.reports}
      selectedRequest={result.selectedReport}
      reportedUserCounts={result.reportedUserCounts}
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
    <main className="flex flex-1 flex-col">
      <PageBand title="Pending reports">
        <p>Review reports submitted by the Patas community.</p>
      </PageBand>
      <PageBody>
        <Suspense fallback={<ReportsLoading tab="listings" />}>
          <AdminReportsPageContent searchParams={searchParams} />
        </Suspense>
      </PageBody>
    </main>
  );
}
