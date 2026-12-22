import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { buttonClass } from "@/components/ui/button-class";
import { EmptyState } from "@/components/ui/empty-state";
import { Loading } from "@/components/ui/loading";
import { Notice } from "@/components/ui/notice";
import { PageBand, PageBody } from "@/components/ui/page-band";
import { ConversationRow } from "@/components/adoption/conversation-row";
import { auth } from "@/lib/auth";
import {
  groupConversations,
  type ConversationSummary,
} from "@/lib/conversations";
import { getConversations } from "@/lib/conversations-api";

export const metadata: Metadata = {
  title: "Messages | Patas",
};

// US-43: every conversation I am part of, active first, then the ones that ended.
async function ConversationsContent() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/login");
  }

  const result = await getConversations();
  if (result.kind === "unavailable") {
    return (
      <Notice tone="warn">
        Your conversations are not available right now, please try again later.
      </Notice>
    );
  }

  if (result.conversations.length === 0) {
    return (
      <EmptyState
        title="No conversations yet"
        species="cat"
        action={
          <Link href="/requests" className={buttonClass()}>
            See my requests
          </Link>
        }
      >
        <p>A conversation starts when an owner accepts a request.</p>
      </EmptyState>
    );
  }

  const { active, ended } = groupConversations(result.conversations);
  return (
    <div className="grid gap-10">
      <ConversationSection id="active" title="Active" conversations={active} />
      <ConversationSection id="ended" title="Ended" conversations={ended} />
    </div>
  );
}

function ConversationSection({
  id,
  title,
  conversations,
}: {
  id: string;
  title: string;
  conversations: ConversationSummary[];
}) {
  if (conversations.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby={`${id}-heading`}>
      <h2
        id={`${id}-heading`}
        className="mb-4 font-sign text-3xl font-extrabold leading-none"
      >
        {title}
      </h2>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface shadow-card">
        {conversations.map((conversation) => (
          <ConversationRow
            key={conversation.application_id}
            conversation={conversation}
          />
        ))}
      </ul>
    </section>
  );
}

// The list is request-time data and is rendered on the server inside Suspense.
export default function ConversationsPage() {
  return (
    <main className="flex flex-1 flex-col">
      <PageBand title="Messages" peek="dog">
        <p>Every conversation about your requests, the most recent first.</p>
      </PageBand>
      <PageBody width="reading">
        <Suspense fallback={<Loading>Loading your conversations…</Loading>}>
          <ConversationsContent />
        </Suspense>
      </PageBody>
    </main>
  );
}
