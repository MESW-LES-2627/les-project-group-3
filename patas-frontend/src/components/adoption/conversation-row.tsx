import Link from "next/link";

import { AnimalPhoto } from "@/components/animal/animal-photo";
import { applicationStatusLabel } from "@/lib/adoption-status";
import { canSend } from "@/lib/conversation";
import {
  lastActivity,
  lastMessagePreview,
  roleLabel,
  type ConversationSummary,
} from "@/lib/conversations";
import { personLabel } from "@/lib/username";

// The same fixed locale and time zone as the chat, so the server and the browser
// print the same text.
const WHEN = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Lisbon",
});

type Props = { conversation: ConversationSummary };

// One row of the Messages page (US-43): the whole row opens the conversation.
export function ConversationRow({ conversation }: Props) {
  const when = lastActivity(conversation);
  const ended = !canSend(conversation.status);

  return (
    <li>
      <Link
        href={`/requests/${conversation.application_id}`}
        className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-sm transition hover:border-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
      >
        {/* The name is in the text next to it, so the photo adds nothing to read out. */}
        <div aria-hidden className="shrink-0">
          <AnimalPhoto
            url={conversation.animal_photo_url}
            name={conversation.animal_name}
            className="size-14 rounded-xl"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-base font-semibold text-forest">
              {conversation.animal_name}
            </span>
            <span className="text-sm text-ink">
              {personLabel(
                conversation.other_name,
                conversation.other_username,
              )}
            </span>
            <span className="text-xs text-muted">
              {roleLabel(conversation.my_role)}
            </span>
          </div>
          <p className="mt-1 truncate text-sm text-muted">
            {lastMessagePreview(conversation.last_message)}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <time dateTime={when} className="text-xs text-muted">
            {WHEN.format(new Date(when))}
          </time>
          {ended ? (
            <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-semibold text-forest ring-1 ring-line">
              {applicationStatusLabel(conversation.status)}
            </span>
          ) : null}
        </div>
      </Link>
    </li>
  );
}
