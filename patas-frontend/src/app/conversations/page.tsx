import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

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
      <p className="text-sm text-muted">
        Your conversations are not available right now, please try again later.
      </p>
    );
  }

  if (result.conversations.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-surface px-6 py-12 text-center">
        <p className="text-lg font-semibold text-forest">
          No conversations yet
        </p>
        <p className="mt-2 text-sm text-muted">
          A conversation starts when an owner accepts a request.
        </p>
        <div className="mt-6">
          <Link
            href="/requests"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-forest px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-leaf focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
          >
            See my requests
          </Link>
        </div>
      </div>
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
        className="mb-4 text-lg font-semibold text-forest"
      >
        {title}
      </h2>
      <ul className="grid gap-3">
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
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6 sm:py-14">
      <div className="border-b border-line pb-8">
        <h1 className="text-4xl font-semibold text-forest sm:text-5xl">
          Messages
        </h1>
        <p className="mt-3 max-w-xl text-base leading-7 text-muted">
          Every conversation about your requests, the most recent first.
        </p>
      </div>

      <Suspense
        fallback={
          <p className="text-sm text-muted">Loading your conversations…</p>
        }
      >
        <ConversationsContent />
      </Suspense>
    </main>
  );
}
