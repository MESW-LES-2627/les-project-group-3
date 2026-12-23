import type { Metadata } from "next";
import { headers } from "next/headers";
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
import { BackLink } from "@/components/ui/back-link";
import { Loading } from "@/components/ui/loading";
import { Notice } from "@/components/ui/notice";
import { RequestStatusTag } from "@/components/ui/status-tag";
import { submitReportAction } from "@/app/reports/actions";
import { getRequest } from "@/lib/adoption-api";
import { showsGuidelines } from "@/lib/adoption-guidelines";
import { canTick, showsChecklist } from "@/lib/handover-checklist";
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
      <Notice tone="warn">
        This conversation is not available right now, please try again later.
      </Notice>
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
      <div className="grid gap-stack">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <h1 className="min-w-0 break-words font-sign text-5xl font-extrabold leading-[0.95] sm:text-6xl">
                {request.animal_name}
              </h1>
              <RequestStatusTag status={request.status} />
            </div>
            <p className="mt-2 text-lg text-muted">{who}</p>
          </div>
          {messages !== null ? (
            <ReportButton
              target={reportTarget}
              action={submitReportAction}
              initiallySubmitted={hasActiveReport}
            />
          ) : null}
        </div>
        {request.is_removed_by_admin ? (
          <AdminRemovalNotice
            subject="request"
            reason={request.admin_removal_reason ?? null}
          />
        ) : null}
        {/* US-41: the "other side confirmed" notification leads here, so the
            handover can be confirmed here as on the Requests page. */}
        <HandoverConfirmation
          conversation={conversation}
          action={confirmHandoverAction}
        />
        {showsGuidelines(request.status) ? <AdoptionGuidelines /> : null}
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
        <div className="flex flex-col gap-stack lg:flex-row lg:items-start">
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
        <Notice tone="warn">
          The conversation is not available right now, please try again later.
        </Notice>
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
        <Notice tone="warn">
          Your log is not available right now, please try again later.
        </Notice>
      )}
    </>
  );
}

export default function ConversationPage({ params }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-stack px-4 py-8 sm:px-6">
      <BackLink href="/requests">Requests</BackLink>

      <Suspense
        fallback={<Loading>Loading the conversation…</Loading>}
      >
        <ConversationContent params={params} />
      </Suspense>
    </main>
  );
}
