"use client";

import { TriangleAlert } from "lucide-react";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";

import { AnswerPanel } from "@/components/adoption/answer-panel";
import { HandoverConfirmation } from "@/components/adoption/handover-confirmation";
import { OpenConversationLink } from "@/components/adoption/open-conversation-link";
import { RequestTimeline } from "@/components/adoption/request-timeline";
import { ReportButton } from "@/components/report-button";
import { AdminRemovalNotice } from "@/components/animal/admin-removal-notice";
import { AnimalPhoto } from "@/components/animal/animal-photo";
import {
  filterByStatus,
  statusFilterOf,
  type AnswerAction,
  type ConfirmHandoverAction,
  type ReceivedRequest,
} from "@/lib/adoption";
import {
  isTargetActivelyReported,
  type ReportAction,
  type ReportTarget,
} from "@/lib/reporting";
import {
  APPLICATION_STATUS,
  applicationStatusLabel,
  type ApplicationStatus,
} from "@/lib/adoption-status";
import {
  ENERGY_OPTIONS,
  EXPERIENCE_OPTIONS,
  HOUSING_OPTIONS,
  TIME_AWAY_OPTIONS,
} from "@/lib/matchmaker-profile";
import { personInitials } from "@/lib/profile";
import {
  timelineRefreshKey,
  type LoadTimelineAction,
} from "@/lib/timeline";
import { personLabel } from "@/lib/username";

const FILTERS: (ApplicationStatus | null)[] = [null, ...APPLICATION_STATUS];
const DATE = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "UTC",
});

type ReceivedRequestListProps = {
  requests: ReceivedRequest[];
  answer: AnswerAction;
  confirmHandover: ConfirmHandoverAction;
  loadTimeline: LoadTimelineAction;
  report: ReportAction;
  activeReportTargets: ReportTarget[];
};

function optionLabel<T extends string>(
  options: readonly { value: T; label: string }[],
  value: T,
): string {
  return options.find((option) => option.value === value)?.label ?? value;
}

function profileAnswers(request: ReceivedRequest): [string, string][] {
  const profile = request.applicant_profile;
  return [
    ["Home", optionLabel(HOUSING_OPTIONS, profile.housing)],
    ["Time away", optionLabel(TIME_AWAY_OPTIONS, profile.time_away)],
    ["Activity", optionLabel(ENERGY_OPTIONS, profile.activity)],
    ["Experience", optionLabel(EXPERIENCE_OPTIONS, profile.experience)],
    ["Children", profile.has_children ? "Yes" : "No"],
    ["Dogs", profile.has_dogs ? "Yes" : "No"],
    ["Cats", profile.has_cats ? "Yes" : "No"],
  ];
}

export function ReceivedRequestList({
  requests,
  answer,
  confirmHandover,
  loadTimeline,
  report,
  activeReportTargets,
}: ReceivedRequestListProps) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const active = statusFilterOf(searchParams.get("status"));
  const shown = filterByStatus(requests, active);

  function choose(status: ApplicationStatus | null) {
    const params = new URLSearchParams(searchParams);
    if (status === null) {
      params.delete("status");
    } else {
      params.set("status", status);
    }
    const query = params.toString();
    window.history.replaceState(
      null,
      "",
      query ? `${pathname}?${query}` : pathname,
    );
  }

  if (requests.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-surface px-6 py-12 text-center">
        <p className="text-lg font-semibold text-forest">
          No requests received yet
        </p>
        <p className="mt-2 text-sm text-muted">
          Requests for your animals will show up here.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div
        role="group"
        aria-label="Filter by status"
        className="mb-5 flex flex-wrap gap-2"
      >
        {FILTERS.map((status) => {
          const pressed = status === active;
          return (
            <button
              key={status ?? "all"}
              type="button"
              aria-pressed={pressed}
              onClick={() => choose(status)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
                pressed
                  ? "bg-forest text-white ring-forest"
                  : "bg-surface text-muted ring-line hover:text-forest hover:ring-forest"
              }`}
            >
              {status === null ? "All" : applicationStatusLabel(status)}
            </button>
          );
        })}
      </div>

      {shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface px-6 py-10 text-center">
          <p className="text-sm text-muted">
            No {applicationStatusLabel(active ?? "").toLowerCase()} requests.
          </p>
          <button
            type="button"
            onClick={() => choose(null)}
            className="mt-3 text-sm font-semibold text-forest underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
          >
            Show all
          </button>
        </div>
      ) : (
        <ul className="grid gap-4">
          {shown.map((request) => (
            <li
              key={request.id}
              className="rounded-2xl border border-line bg-surface p-5 shadow-sm"
            >
              <div className="flex gap-4">
                <AnimalPhoto
                  url={request.animal_photo_url}
                  name={request.animal_name}
                  href={`/animals/${request.animal_id}`}
                  className="size-20 shrink-0 rounded-xl"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xl font-semibold text-forest">
                      {request.animal_name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-semibold text-forest ring-1 ring-line">
                        {applicationStatusLabel(request.status)}
                      </span>
                      <ReportButton
                        target={{ type: "request", id: request.id }}
                        action={report}
                        initiallySubmitted={isTargetActivelyReported(
                          activeReportTargets,
                          { type: "request", id: request.id },
                        )}
                      />
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Received {DATE.format(new Date(request.created_at))}
                  </p>
                  <p className="mt-2 text-sm text-muted">
                    Requested by{" "}
                    <span className="font-semibold text-forest">
                      {personLabel(request.applicant_name, request.applicant_username)}
                    </span>
                  </p>
                </div>
              </div>

              {request.is_removed_by_admin ? (
                <div className="mt-4">
                  <AdminRemovalNotice
                    subject="request"
                    reason={request.admin_removal_reason ?? null}
                  />
                </div>
              ) : null}

              <p className="mt-4 text-sm font-medium text-forest">
                Applicant&apos;s note
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-muted">
                {request.note}
              </p>

              <div className="mt-5 grid gap-5 border-t border-line pt-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                <section aria-label="About the applicant">
                  <h4 className="text-sm font-semibold text-forest">
                    About the applicant
                  </h4>
                  <div className="mt-3 flex items-start gap-3">
                    {request.applicant_photo_url ? (
                      <Image
                        src={request.applicant_photo_url}
                        alt={`${request.applicant_name} profile photo`}
                        width={56}
                        height={56}
                        unoptimized
                        className="size-14 shrink-0 rounded-full border border-line object-cover"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className="flex size-14 shrink-0 items-center justify-center rounded-full border border-line bg-leaf-tint text-sm font-semibold text-forest"
                      >
                        {personInitials(request.applicant_name)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-forest">
                        {personLabel(
                          request.applicant_name,
                          request.applicant_username,
                        )}
                      </p>
                      {request.applicant_bio ? (
                        <p className="mt-1 whitespace-pre-wrap text-sm text-muted">
                          {request.applicant_bio}
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-muted">
                          No profile description added yet.
                        </p>
                      )}
                    </div>
                  </div>
                </section>

                <section aria-label="Applicant's Matchmaker profile">
                  <h4 className="text-sm font-semibold text-forest">
                    Matchmaker profile
                  </h4>
                  <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                    {profileAnswers(request).map(([label, answer]) => (
                      <div
                        key={label}
                        className="flex items-baseline justify-between gap-3"
                      >
                        <dt className="text-muted">{label}</dt>
                        <dd className="text-right font-medium text-forest">
                          {answer}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              </div>

              {request.compatibility_concerns.length > 0 ? (
                <section
                  aria-label="Compatibility concerns"
                  className="mt-4 rounded-xl bg-amber-50 p-4"
                >
                  <h4 className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                    <TriangleAlert
                      aria-hidden="true"
                      className="size-4 shrink-0 text-amber-700"
                    />
                    Compatibility concerns
                  </h4>
                  <ul className="mt-2 grid gap-1.5 text-sm text-amber-900">
                    {request.compatibility_concerns.map((concern) => (
                      <li key={concern}>{concern}</li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {request.owner_note ? (
                <>
                  <p className="mt-4 text-sm font-medium text-forest">
                    Your reply
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-muted">
                    {request.owner_note}
                  </p>
                </>
              ) : null}

              <AnswerPanel
                applicationId={request.id}
                animalId={request.animal_id}
                status={request.status}
                action={answer}
              />

              {request.status === "accepted" ? (
                <div className="mt-4 flex flex-col items-start gap-3 border-t border-line pt-4">
                  <OpenConversationLink applicationId={request.id} />
                  <HandoverConfirmation
                    conversation={{ role: "owner", request }}
                    action={confirmHandover}
                  />
                </div>
              ) : null}

              <RequestTimeline
                applicationId={request.id}
                refreshKey={timelineRefreshKey(request)}
                loadTimeline={loadTimeline}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
