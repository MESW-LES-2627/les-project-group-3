"use client";

import { AnswerPanel } from "@/components/adoption/answer-panel";
import { HandoverConfirmation } from "@/components/adoption/handover-confirmation";
import { OpenConversationLink } from "@/components/adoption/open-conversation-link";
import { RequestCard, RequestNote } from "@/components/adoption/request-card";
import { RequestTimeline } from "@/components/adoption/request-timeline";
import {
  NoneWithStatus,
  StatusFilter,
  useStatusFilter,
} from "@/components/adoption/status-filter";
import { ReportButton } from "@/components/report-button";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { PersonPhoto } from "@/components/ui/person-photo";
import {
  filterByStatus,
  type AnswerAction,
  type ConfirmHandoverAction,
  type ReceivedRequest,
} from "@/lib/adoption";
import {
  ENERGY_OPTIONS,
  EXPERIENCE_OPTIONS,
  HOUSING_OPTIONS,
  TIME_AWAY_OPTIONS,
} from "@/lib/matchmaker-profile";
import {
  isTargetActivelyReported,
  type ReportAction,
  type ReportTarget,
} from "@/lib/reporting";
import {
  timelineRefreshKey,
  type LoadTimelineAction,
} from "@/lib/timeline";
import { personLabel } from "@/lib/username";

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
  const [active, choose] = useStatusFilter();
  const shown = filterByStatus(requests, active);

  if (requests.length === 0) {
    return (
      <EmptyState title="No requests received yet" species="cat">
        <p>Requests for your animals will show up here.</p>
      </EmptyState>
    );
  }

  return (
    <div>
      <StatusFilter active={active} choose={choose} />

      {shown.length === 0 ? (
        <NoneWithStatus active={active} choose={choose} />
      ) : (
        <ul className="grid gap-stack">
          {shown.map((request) => (
            <RequestCard
              key={request.id}
              request={request}
              dated="Received"
              who={
                <>
                  Requested by{" "}
                  <span className="font-bold text-ink">
                    {personLabel(
                      request.applicant_name,
                      request.applicant_username,
                    )}
                  </span>
                </>
              }
              aside={
                <ReportButton
                  target={{ type: "request", id: request.id }}
                  action={report}
                  initiallySubmitted={isTargetActivelyReported(
                    activeReportTargets,
                    { type: "request", id: request.id },
                  )}
                />
              }
            >
              <RequestNote title="Applicant's note">{request.note}</RequestNote>

              <section aria-label="About the applicant">
                <h4 className="font-bold">About the applicant</h4>
                <div className="mt-3 flex items-start gap-4">
                  <PersonPhoto
                    url={request.applicant_photo_url}
                    name={request.applicant_name}
                  />
                  <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-muted">
                    {request.applicant_bio ??
                      "No profile description added yet."}
                  </p>
                </div>
              </section>

              <section aria-label="Applicant's Matchmaker profile">
                <h4 className="font-bold">Matchmaker profile</h4>
                <dl className="mt-1 grid gap-x-8 sm:grid-cols-2">
                  {profileAnswers(request).map(([label, answer]) => (
                    <div
                      key={label}
                      className="flex items-baseline justify-between gap-3 border-b border-line py-2"
                    >
                      <dt className="text-muted">{label}</dt>
                      <dd className="text-right font-bold">{answer}</dd>
                    </div>
                  ))}
                </dl>
              </section>

              {request.compatibility_concerns.length > 0 ? (
                <section aria-label="Compatibility concerns">
                  <Notice tone="warn">
                    <h4 className="font-bold">Compatibility concerns</h4>
                    <ul className="mt-1 grid gap-1">
                      {request.compatibility_concerns.map((concern) => (
                        <li key={concern}>{concern}</li>
                      ))}
                    </ul>
                  </Notice>
                </section>
              ) : null}

              {request.owner_note ? (
                <RequestNote title="Your reply">{request.owner_note}</RequestNote>
              ) : null}

              {request.status === "accepted" || request.status === "adopted" ? (
                <HandoverConfirmation
                  conversation={{ role: "owner", request }}
                  action={confirmHandover}
                />
              ) : null}

              <div className="flex flex-wrap gap-3 empty:hidden">
                {request.status === "accepted" ? (
                  <OpenConversationLink applicationId={request.id} />
                ) : null}
                <AnswerPanel
                  applicationId={request.id}
                  animalId={request.animal_id}
                  status={request.status}
                  action={answer}
                />
              </div>

              <RequestTimeline
                applicationId={request.id}
                refreshKey={timelineRefreshKey(request)}
                loadTimeline={loadTimeline}
              />
            </RequestCard>
          ))}
        </ul>
      )}
    </div>
  );
}
