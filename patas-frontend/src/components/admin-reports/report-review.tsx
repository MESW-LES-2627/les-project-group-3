import Image from "next/image";
import Link from "next/link";

import type {
  AdminConversationMessage,
  AdminListingReportDetail,
  AdminListingReportSummary,
  AdminMessageReportDetail,
  AdminMessageReportSummary,
  AdminReportSummary,
  AdminReportUser,
  AdminRequestReport,
  AdminUserReportCounts,
} from "@/lib/reports-api";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkTabs } from "@/components/ui/link-tabs";
import { Loading } from "@/components/ui/loading";
import { Notice } from "@/components/ui/notice";
import { DismissReport } from "@/components/admin-reports/dismiss-report";
import { RemoveListing } from "@/components/admin-reports/remove-listing";
import { RemoveRequest } from "@/components/admin-reports/remove-request";
import { SuspendUser } from "@/components/admin-reports/suspend-user";

// The same fixed locale and Portuguese time as the notifications page.
const WHEN = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Lisbon",
});

export type AdminReportsTab = "listings" | "requests" | "messages";

const TABS: { id: AdminReportsTab; label: string }[] = [
  { id: "listings", label: "Listings" },
  { id: "requests", label: "Requests" },
  { id: "messages", label: "Messages" },
];

export function ReportsLoading({ tab }: { tab: AdminReportsTab }) {
  const label = tab === "messages" ? "messages" : tab;
  return (
    <Loading>{`Loading ${label} reports...`}</Loading>
  );
}

export function ReportReview({
  tab,
  listings = [],
  requests = [],
  messages = [],
  selectedListing,
  selectedRequest,
  selectedMessage,
  reportedUserCounts,
  unauthorized = false,
  error,
}: {
  tab: AdminReportsTab;
  listings?: AdminListingReportSummary[];
  requests?: AdminRequestReport[];
  messages?: AdminMessageReportSummary[];
  selectedListing?: AdminListingReportDetail;
  selectedRequest?: AdminRequestReport;
  selectedMessage?: AdminMessageReportDetail;
  reportedUserCounts?: AdminUserReportCounts;
  unauthorized?: boolean;
  error?: string;
}) {
  return (
    <>
      <LinkTabs
        label="Report categories"
        tabs={TABS.map((item) => ({
          href: `/admin/reports?tab=${item.id}`,
          label: item.label,
          current: tab === item.id,
        }))}
      />

      {unauthorized ? (
        <Notice tone="danger" role="alert">
          You are not authorized to review reports.
        </Notice>
      ) : error ? (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      ) : tab === "listings" ? (
        <ListingsPanel
          reports={listings}
          selectedReport={selectedListing}
          reportedUserCounts={reportedUserCounts}
        />
      ) : tab === "requests" ? (
        <RequestsPanel
          reports={requests}
          selectedReport={selectedRequest}
          reportedUserCounts={reportedUserCounts}
        />
      ) : (
        <MessagesPanel
          reports={messages}
          selectedReport={selectedMessage}
          reportedUserCounts={reportedUserCounts}
        />
      )}
    </>
  );
}

function ListingsPanel({
  reports,
  selectedReport,
  reportedUserCounts,
}: {
  reports: AdminListingReportSummary[];
  selectedReport?: AdminListingReportDetail;
  reportedUserCounts?: AdminUserReportCounts;
}) {
  if (reports.length === 0) {
    return <EmptyQueue label="listing" />;
  }
  return (
    <div className="grid gap-stack lg:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1.2fr)]">
      <ReportList
        tab="listings"
        reports={reports}
        selectedId={selectedReport?.id}
        targetName={(report) => report.animal_name}
      />
      {selectedReport ? (
        <ListingDetail
          report={selectedReport}
          reportedUserCounts={reportedUserCounts}
        />
      ) : (
        <SelectionPrompt />
      )}
    </div>
  );
}

function RequestsPanel({
  reports,
  selectedReport,
  reportedUserCounts,
}: {
  reports: AdminRequestReport[];
  selectedReport?: AdminRequestReport;
  reportedUserCounts?: AdminUserReportCounts;
}) {
  if (reports.length === 0) {
    return <EmptyQueue label="request" />;
  }
  return (
    <div className="grid gap-stack lg:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1.2fr)]">
      <ReportList
        tab="requests"
        reports={reports}
        selectedId={selectedReport?.id}
        targetName={(report) => report.animal_name}
      />
      {selectedReport ? (
        <RequestDetail
          report={selectedReport}
          reportedUserCounts={reportedUserCounts}
        />
      ) : (
        <SelectionPrompt />
      )}
    </div>
  );
}

function MessagesPanel({
  reports,
  selectedReport,
  reportedUserCounts,
}: {
  reports: AdminMessageReportSummary[];
  selectedReport?: AdminMessageReportDetail;
  reportedUserCounts?: AdminUserReportCounts;
}) {
  if (reports.length === 0) {
    return <EmptyQueue label="message" />;
  }
  return (
    <div className="grid gap-stack lg:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1.2fr)]">
      <ReportList
        tab="messages"
        reports={reports}
        selectedId={selectedReport?.id}
        targetName={(report) => report.animal_name}
      />
      {selectedReport ? (
        <MessageDetail
          report={selectedReport}
          reportedUserCounts={reportedUserCounts}
        />
      ) : (
        <SelectionPrompt />
      )}
    </div>
  );
}

function ReportList({
  tab,
  reports,
  selectedId,
  targetName,
}: {
  tab: "listings" | "requests" | "messages";
  reports:
    | AdminListingReportSummary[]
    | AdminRequestReport[]
    | AdminMessageReportSummary[];
  selectedId?: string;
  targetName: (
    report:
      | AdminListingReportSummary
      | AdminRequestReport
      | AdminMessageReportSummary,
  ) => string;
}) {
  return (
    <ul className="h-fit divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
      {reports.map((report) => (
        <li key={report.id}>
          <Link
            href={`/admin/reports?tab=${tab}&report=${encodeURIComponent(report.id)}`}
            aria-current={selectedId === report.id ? "true" : undefined}
            className="group block p-4 transition-colors hover:bg-mist focus-visible:-outline-offset-4 aria-[current=true]:bg-petrol aria-[current=true]:text-white aria-[current=true]:[--focus-ring:var(--color-apricot)]"
          >
            <p className="text-lg font-bold leading-tight">{report.reason}</p>
            <p className="mt-1 text-muted group-aria-[current=true]:text-white">
              {tab === "listings"
                ? "Listing"
                : tab === "requests"
                  ? "Request"
                  : "Conversation"}
              : {targetName(report)}
            </p>
            <p className="mt-1 text-muted group-aria-[current=true]:text-white">
              {report.reporter.display_name} (@{report.reporter.username})
            </p>
            <time
              className="mt-2 block text-sm text-muted group-aria-[current=true]:text-white/85"
              dateTime={report.created_at}
            >
              {WHEN.format(new Date(report.created_at))}
            </time>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function MessageDetail({
  report,
  reportedUserCounts,
}: {
  report: AdminMessageReportDetail;
  reportedUserCounts?: AdminUserReportCounts;
}) {
  return (
    <article className="min-w-0 rounded-2xl bg-surface p-card shadow-card">
      <ReportMetadata
        report={report}
        reportedUser={report.reported_user}
        reportedUserCounts={reportedUserCounts}
      />
      <section className="mt-6 border-t border-line pt-5">
        <h3 className="font-sign text-3xl font-extrabold leading-none">{report.animal_name}</h3>
        {report.messages.length === 0 ? (
          <p className="mt-4 text-sm text-muted">
            No messages in this conversation.
          </p>
        ) : (
          <ol className="mt-4 max-h-[60vh] space-y-4 overflow-y-auto overscroll-contain pr-2">
            {report.messages.map((message) => (
              <li
                key={message.id}
                className="rounded-xl bg-porcelain p-panel"
              >
                <MessageContent message={message} animalName={report.animal_name} />
              </li>
            ))}
          </ol>
        )}
      </section>
      <div className="mt-6 flex flex-wrap gap-3 border-t border-line pt-5">
        <RemoveRequest reportId={report.id} source="messages" />
        <SuspendUser
          userId={report.reported_user.id}
          displayName={report.reported_user.display_name}
        />
        <DismissReport
          reportId={report.id}
          animalName={report.animal_name}
          targetType="conversation"
        />
      </div>
    </article>
  );
}

function MessageContent({
  message,
  animalName,
}: {
  message: AdminConversationMessage;
  animalName: string;
}) {
  return (
    <>
      <p className="text-ink">
        <span className="font-bold">From:</span>{" "}
        {message.sender.display_name} (@{message.sender.username})
      </p>
      <time
        className="mt-1 block text-sm text-muted"
        dateTime={message.sent_at}
      >
        {WHEN.format(new Date(message.sent_at))}
      </time>
      {message.kind === "text" ? (
        <p className="mt-3 whitespace-pre-wrap leading-6">
          {message.body}
        </p>
      ) : (
        <AttachmentContent message={message} animalName={animalName} />
      )}
    </>
  );
}

function AttachmentContent({
  message,
  animalName,
}: {
  message: Exclude<AdminConversationMessage, { kind: "text" }>;
  animalName: string;
}) {
  const url = message.attachment_url;
  if (!url) {
    return null;
  }

  const kindLabel = message.kind === "photo" ? "Photo" : "Document";
  return (
    <div className="mt-3">
      <p className="text-ink">
        <span className="font-bold">Kind:</span> {kindLabel}
      </p>
      {message.file_name && (
        <p className="mt-1 text-ink">
          <span className="font-bold">File name:</span> {message.file_name}
        </p>
      )}
      {message.file_size !== null && (
        <p className="mt-1 text-ink">
          <span className="font-bold">File size:</span> {message.file_size}{" "}
          bytes
        </p>
      )}
      {message.content_type && (
        <p className="mt-1 text-ink">
          <span className="font-bold">File type:</span>{" "}
          {message.content_type}
        </p>
      )}
      {message.kind === "photo" ? (
        <object
          data={url}
          type={message.content_type ?? undefined}
          aria-label={`${animalName} conversation photo`}
          className="mt-3 aspect-[4/3] w-full max-w-xl rounded-lg bg-mist object-contain"
        >
          <p role="status" className="p-3 text-sm text-muted">
            Photo preview unavailable.{" "}
            <a className="link" href={url}>
              Open photo
            </a>
          </p>
        </object>
      ) : (
        <a
          className="mt-3 inline-flex link"
          href={url}
          download={message.file_name ?? undefined}
        >
          Open or download document
        </a>
      )}
    </div>
  );
}

function ListingDetail({
  report,
  reportedUserCounts,
}: {
  report: AdminListingReportDetail;
  reportedUserCounts?: AdminUserReportCounts;
}) {
  return (
    <article className="min-w-0 rounded-2xl bg-surface p-card shadow-card">
      <ReportMetadata
        report={report}
        reportedUser={report.reported_user}
        reportedUserCounts={reportedUserCounts}
      />
      <section className="mt-6 border-t border-line pt-5">
        <h3 className="font-sign text-3xl font-extrabold leading-none">{report.animal_name}</h3>
        <OptionalText label="Special care notes" value={report.special_care_notes} />
        <OptionalText label="Other details" value={report.other_details} />
        {report.photo_urls.length > 0 && (
          <div className="mt-5">
            <h4 className="mb-3 font-bold">Photos</h4>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {report.photo_urls.map((url, index) => (
                <li key={`${url}-${index}`}>
                  <Image
                    src={url}
                    alt={`${report.animal_name} photo ${index + 1}`}
                    width={320}
                    height={240}
                    unoptimized
                    className="aspect-[4/3] w-full rounded-lg object-cover"
                  />
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
      <div className="mt-6 flex flex-wrap gap-3 border-t border-line pt-5">
        <RemoveListing reportId={report.id} />
        <SuspendUser
          userId={report.reported_user.id}
          displayName={report.reported_user.display_name}
        />
        <DismissReport reportId={report.id} animalName={report.animal_name} />
      </div>
    </article>
  );
}

function RequestDetail({
  report,
  reportedUserCounts,
}: {
  report: AdminRequestReport;
  reportedUserCounts?: AdminUserReportCounts;
}) {
  return (
    <article className="min-w-0 rounded-2xl bg-surface p-card shadow-card">
      <ReportMetadata
        report={report}
        reportedUser={report.reported_user}
        reportedUserCounts={reportedUserCounts}
      />
      <section className="mt-6 border-t border-line pt-5">
        <h3 className="font-sign text-3xl font-extrabold leading-none">{report.animal_name}</h3>
        <OptionalText label="Applicant note" value={report.applicant_note} />
        <OptionalText label="Owner note" value={report.owner_note} />
        <p className="mt-4 text-ink">
          <span className="font-bold">Request status:</span>{" "}
          {report.application_status}
        </p>
      </section>
      <div className="mt-6 flex flex-wrap gap-3 border-t border-line pt-5">
        <RemoveRequest reportId={report.id} source="requests" />
        <SuspendUser
          userId={report.reported_user.id}
          displayName={report.reported_user.display_name}
        />
        <DismissReport
          reportId={report.id}
          animalName={report.animal_name}
          targetType="request"
        />
      </div>
    </article>
  );
}

function ReportMetadata({
  report,
  reportedUser,
  reportedUserCounts,
}: {
  report: AdminReportSummary;
  reportedUser: AdminReportUser;
  reportedUserCounts?: AdminUserReportCounts;
}) {
  return (
    <header>
      <h2 className="font-sign text-4xl font-extrabold leading-none">{report.reason}</h2>
      <p className="mt-3 text-ink">
        <span className="font-bold">Reported user:</span>{" "}
        {reportedUser.display_name}
        {reportedUser.username ? ` (@${reportedUser.username})` : ""}
      </p>
      {reportedUserCounts && (
        <section
          aria-label="Reported user moderation history"
          className="mt-3 rounded-xl bg-mist p-panel"
        >
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-bold text-ink">
              Reports against this user across the platform
            </p>
            <span className="group relative inline-flex items-center">
              <button
                type="button"
                aria-label="What do Resolved and Dismissed mean?"
                aria-describedby={`report-status-tooltip-${report.id}`}
                className="inline-flex size-7 items-center justify-center rounded-full border border-line bg-surface text-sm font-bold text-muted transition hover:border-petrol hover:text-ink"
              >
                ?
              </button>
              <span
                id={`report-status-tooltip-${report.id}`}
                role="tooltip"
                className="pointer-events-none invisible absolute bottom-full left-1/2 z-10 mb-2 w-72 -translate-x-1/2 rounded-lg bg-ink px-3 py-2 text-sm font-normal leading-5 text-white opacity-0 shadow-md transition group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
              >
                <strong>Resolved:</strong> wrongdoing was confirmed and a
                moderation action was taken (removing a listing or request, or
                suspending the user).
                <br />
                <strong>Dismissed:</strong> no wrongdoing was found and no
                action was taken.
              </span>
            </span>
          </div>
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
            <div>
              <dt className="inline font-bold">Total:</dt>{" "}
              <dd className="inline">{reportedUserCounts.total}</dd>
            </div>
            <div>
              <dt className="inline font-bold">Pending:</dt>{" "}
              <dd className="inline">{reportedUserCounts.pending}</dd>
            </div>
            <div>
              <dt className="inline font-bold">Resolved:</dt>{" "}
              <dd className="inline">{reportedUserCounts.resolved}</dd>
            </div>
            <div>
              <dt className="inline font-bold">Dismissed:</dt>{" "}
              <dd className="inline">{reportedUserCounts.dismissed}</dd>
            </div>
          </dl>
          <p className="mt-2 text-sm text-muted">
            Resolved means moderation action was taken; dismissed means no wrongdoing was found.
          </p>
        </section>
      )}
      <p className="mt-3 text-ink">
        <span className="font-bold">Reported by:</span>{" "}
        {report.reporter.display_name} (@{report.reporter.username})
      </p>
      <p className="mt-2 text-ink">
        <span className="font-bold">Submitted:</span>{" "}
        <time dateTime={report.created_at}>{WHEN.format(new Date(report.created_at))}</time>
      </p>
    </header>
  );
}

function OptionalText({ label, value }: { label: string; value: string | null }) {
  if (!value) {
    return null;
  }
  return (
    <p className="mt-4 whitespace-pre-wrap leading-6">
      <span className="font-bold">{label}:</span> {value}
    </p>
  );
}

// A queue with nothing in it is good news.
function EmptyQueue({ label }: { label: "listing" | "request" | "message" }) {
  return <EmptyState title={`No pending ${label} reports.`} species="rabbit" />;
}

function SelectionPrompt() {
  return (
    <p className="h-fit rounded-2xl bg-mist p-card text-muted">
      Select a report to review its details.
    </p>
  );
}
