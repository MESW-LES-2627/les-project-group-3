"use client";

import Link from "next/link";

import { buttonClass } from "@/components/ui/button-class";
import { EmptyState } from "@/components/ui/empty-state";
import {
  canWithdraw,
  filterByStatus,
  type ConfirmHandoverAction,
  type SentRequest,
  type WithdrawAction,
} from "@/lib/adoption";
import {
  timelineRefreshKey,
  type LoadTimelineAction,
} from "@/lib/timeline";

import { HandoverConfirmation } from "./handover-confirmation";
import { OpenConversationLink } from "./open-conversation-link";
import { RequestCard, RequestNote } from "./request-card";
import { RequestTimeline } from "./request-timeline";
import { NoneWithStatus, StatusFilter, useStatusFilter } from "./status-filter";
import { WithdrawButton } from "./withdraw-button";

type SentRequestListProps = {
  requests: SentRequest[];
  withdraw: WithdrawAction;
  confirmHandover: ConfirmHandoverAction;
  loadTimeline: LoadTimelineAction;
};

export function SentRequestList({
  requests,
  withdraw,
  confirmHandover,
  loadTimeline,
}: SentRequestListProps) {
  const [active, choose] = useStatusFilter();
  const shown = filterByStatus(requests, active);

  if (requests.length === 0) {
    return (
      <EmptyState
        title="No requests yet"
        action={
          <Link href="/animals" className={buttonClass()}>
            Browse animals
          </Link>
        }
      >
        <p>You have not asked to adopt any animal yet.</p>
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
            <RequestCard key={request.id} request={request} dated="Sent">
              <RequestNote title="Your note">{request.note}</RequestNote>
              {request.owner_note ? (
                <RequestNote title="Owner's reply">
                  {request.owner_note}
                </RequestNote>
              ) : null}

              {request.status === "accepted" || request.status === "adopted" ? (
                <HandoverConfirmation
                  conversation={{ role: "applicant", request }}
                  action={confirmHandover}
                />
              ) : null}

              {canWithdraw(request.status) ? (
                <div className="flex flex-wrap gap-3">
                  {request.status === "accepted" ? (
                    <OpenConversationLink applicationId={request.id} />
                  ) : null}
                  <WithdrawButton
                    applicationId={request.id}
                    animalId={request.animal_id}
                    animalName={request.animal_name}
                    status={request.status}
                    action={withdraw}
                  />
                </div>
              ) : null}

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
