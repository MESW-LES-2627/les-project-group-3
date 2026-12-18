import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import {
  addLogEntryAction,
  confirmHandoverAction,
  deleteLogEntryAction,
  editLogEntryAction,
  loadMessagesAction,
  markConversationReadAction,
  sendFileAction,
  sendMessageAction,
  sendQuickRequestAction,
  setHandoverItemAction,
} from "@/app/requests/actions";
import { AdminRemovalNotice } from "@/components/animal/admin-removal-notice";
import { AdoptionGuidelines } from "@/components/adoption/adoption-guidelines";
import { ChatThread } from "@/components/adoption/chat-thread";
import { ConversationLog } from "@/components/adoption/conversation-log";
import { HandoverChecklist } from "@/components/adoption/handover-checklist";
import { HandoverConfirmation } from "@/components/adoption/handover-confirmation";
import { MarkConversationRead } from "@/components/notifications/mark-conversation-read";
import { ReportButton } from "@/components/report-button";
import { SidePanel } from "@/components/adoption/side-panel";
import { submitReportAction } from "@/app/reports/actions";
import { getRequest } from "@/lib/adoption-api";
import { showsGuidelines } from "@/lib/adoption-guidelines";
import { canTick, showsChecklist } from "@/lib/handover-checklist";
import { applicationStatusLabel } from "@/lib/adoption-status";
import { auth } from "@/lib/auth";
import { canSend, hasConversation } from "@/lib/conversation";
import { getMessages } from "@/lib/conversation-api";
import { getLog } from "@/lib/conversation-log-api";
import { getActiveReportTargets } from "@/lib/reports-api";
import { isTargetActivelyReported } from "@/lib/reporting";
import { personLabel } from "@/lib/username";

export const metadata: Metadata = {
  title: "Conversation | Patas",
};

type Props = {
  params: Promise<{ id: string }>;
};

// The page of one request: a compact header with the guidelines (US-24, ADR 0027),
// then the conversation (US-21, ADR 0029) beside the handover checklist (US-25), and
// below them the caller's private log (US-38, ADR 0036).
async function ConversationContent({ params }: Props) {
  const { id } = await params;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/login");
  }

  const result = await getRequest(id);
  if (result.kind === "unavailable") {
    return (
      <p className="text-sm text-muted">
        This conversation is not available right now, please try again later.
      </p>
    );
  }

  // Someone else's request looks like one that does not exist (ADR 0020, decision 5).
  if (result.kind === "not-found") {
    notFound();
  }
  const { conversation } = result;

  const { request } = conversation;
  const who =
    conversation.role === "owner"
      ? `Request from ${personLabel(
          conversation.request.applicant_name,
          conversation.request.applicant_username,
        )}`
      : "Your request";

  // A request accepted at some point has a conversation, even after it ended, and
  // each side has its private log on it (US-38).
  const [messages, log] = hasConversation(request)
    ? await Promise.all([getMessages(request.id), getLog(request.id)])
    : [null, null];
  const reportTarget = { type: "conversation" as const, id: request.id };
  const hasActiveReport =
    messages !== null
      ? isTargetActivelyReported(await getActiveReportTargets(), reportTarget)
      : false;
  const checklist = showsChecklist(request.status) ? (
    <HandoverChecklist
      applicationId={request.id}
      checked={request.handover_checked}
      editable={canTick(request.status)}
      action={setHandoverItemAction}
      collapsible={false}
    />
  ) : null;

  return (
    <>
      <div className="grid gap-3 border-b border-line pb-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-2xl font-semibold text-forest sm:text-3xl">
            {request.animal_name}
          </h1>
          <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-semibold text-forest ring-1 ring-line">
            {applicationStatusLabel(request.status)}
          </span>
          <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
            <p className="text-sm text-muted">{who}</p>
            {messages !== null ? (
              <ReportButton
                target={reportTarget}
                action={submitReportAction}
                initiallySubmitted={hasActiveReport}
              />
            ) : null}
          </div>
        </div>
        {request.is_removed_by_admin ? (
          <AdminRemovalNotice
            subject="request"
            reason={request.admin_removal_reason ?? null}
          />
        ) : null}
        {showsGuidelines(request.status) ? <AdoptionGuidelines /> : null}
        {/* US-41: the "other side confirmed" notification leads here, so the
            handover can be confirmed here as on the Requests page. */}
        <HandoverConfirmation
          conversation={conversation}
          action={confirmHandoverAction}
        />
      </div>

      {/* US-42: entering the conversation reads its message notification. Outside the
          chat, whose key changes with the status, so it runs once per request. */}
      {messages !== null ? (
        <MarkConversationRead
          applicationId={request.id}
          action={markConversationReadAction}
        />
      ) : null}
      {messages === null ? null : messages.kind === "ok" ? (
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-0">
          <ChatThread
            // A new status mounts a fresh chat from the refreshed messages, so a
            // file closed by the request ending shows as no longer available.
            key={request.status}
            applicationId={request.id}
            myId={session.user.id}
            initialMessages={messages.messages}
            canSend={canSend(request.status)}
            isOwner={conversation.role === "owner"}
            send={sendMessageAction}
            sendQuickRequest={sendQuickRequestAction}
            sendFile={sendFileAction}
            loadAfter={loadMessagesAction}
          />
          {checklist ? (
            <SidePanel title="Handover checklist">{checklist}</SidePanel>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted">
          The conversation is not available right now, please try again later.
        </p>
      )}

      {log === null || log.kind === "not-found" ? null : log.kind === "ok" ? (
        <ConversationLog
          applicationId={request.id}
          entries={log.entries}
          editable={canSend(request.status)}
          add={addLogEntryAction}
          edit={editLogEntryAction}
          remove={deleteLogEntryAction}
        />
      ) : (
        <p className="text-sm text-muted">
          Your log is not available right now, please try again later.
        </p>
      )}
    </>
  );
}

export default function ConversationPage({ params }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6 sm:py-14">
      <Link
        href="/requests"
        className="self-start text-sm font-semibold text-leaf underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
      >
        ← Requests
      </Link>

      <Suspense
        fallback={<p className="text-sm text-muted">Loading the conversation…</p>}
      >
        <ConversationContent params={params} />
      </Suspense>
    </main>
  );
}
