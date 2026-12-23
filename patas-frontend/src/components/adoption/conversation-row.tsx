import Link from "next/link";

import { AnimalPhoto } from "@/components/animal/animal-photo";
import { RequestStatusTag } from "@/components/ui/status-tag";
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
        className="group flex items-center gap-4 px-4 py-4 transition-colors hover:bg-mist focus-visible:-outline-offset-4 sm:gap-5 sm:px-5"
      >
        {/* The name is in the text next to it, so the photo adds nothing to read out. */}
        <div aria-hidden className="shrink-0">
          <AnimalPhoto
            url={conversation.animal_photo_url}
            name={conversation.animal_name}
            className="size-16 rounded-xl sm:size-20"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span className="min-w-0 truncate font-sign text-3xl font-extrabold leading-none group-hover:text-petrol">
              {conversation.animal_name}
            </span>
            <time dateTime={when} className="text-sm text-muted">
              {WHEN.format(new Date(when))}
            </time>
          </div>
          <p className="mt-1 leading-snug">
            <span className="font-bold">
              {personLabel(conversation.other_name, conversation.other_username)}
            </span>{" "}
            <span className="text-muted">
              {roleLabel(conversation.my_role)}
            </span>
          </p>
          <div className="mt-1 flex items-center justify-between gap-3">
            <p className="min-w-0 truncate text-muted">
              {lastMessagePreview(conversation.last_message)}
            </p>
            {ended ? <RequestStatusTag status={conversation.status} /> : null}
          </div>
        </div>
      </Link>
    </li>
  );
}
