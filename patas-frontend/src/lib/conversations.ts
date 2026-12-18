// US-43: the Messages page, the list of my conversations.
import { canSend, type MessageKind } from "@/lib/conversation";

export type ConversationRole = "owner" | "applicant";

export type LastMessage = {
  kind: MessageKind;
  // Null for a photo or a PDF: the list never shows a file's name.
  body: string | null;
  sent_at: string;
};

export type ConversationSummary = {
  application_id: string;
  animal_name: string;
  animal_photo_url: string | null;
  status: string;
  my_role: ConversationRole;
  other_name: string;
  other_username: string;
  other_photo_url: string | null;
  accepted_at: string;
  last_message: LastMessage | null;
};

export type ConversationsResult =
  | { kind: "ok"; conversations: ConversationSummary[] }
  | { kind: "unavailable" };

const STRING_FIELDS = [
  "application_id",
  "animal_name",
  "status",
  "other_name",
  "other_username",
  "accepted_at",
] as const;
const OPTIONAL_STRING_FIELDS = ["animal_photo_url", "other_photo_url"] as const;
const ROLES: readonly string[] = ["owner", "applicant"];
const KINDS: readonly string[] = ["text", "photo", "document"];

function isLastMessage(value: unknown): value is LastMessage {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const last = value as Record<string, unknown>;
  return (
    typeof last.kind === "string" &&
    KINDS.includes(last.kind) &&
    (last.body === null || typeof last.body === "string") &&
    typeof last.sent_at === "string"
  );
}

export function isConversationSummary(
  value: unknown,
): value is ConversationSummary {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const row = value as Record<string, unknown>;
  return (
    STRING_FIELDS.every((field) => typeof row[field] === "string") &&
    OPTIONAL_STRING_FIELDS.every(
      (field) => row[field] === null || typeof row[field] === "string",
    ) &&
    typeof row.my_role === "string" &&
    ROLES.includes(row.my_role) &&
    (row.last_message === null || isLastMessage(row.last_message))
  );
}

// Active while the request is accepted, the same rule as sending a message
// (canSend); any other status with a conversation has ended. Keeps the backend's
// order (most recent activity first) inside each group.
export function groupConversations(list: readonly ConversationSummary[]): {
  active: ConversationSummary[];
  ended: ConversationSummary[];
} {
  return {
    active: list.filter((conversation) => canSend(conversation.status)),
    ended: list.filter((conversation) => !canSend(conversation.status)),
  };
}

// The line under the names: the text, or what kind of file was sent.
export function lastMessagePreview(last: LastMessage | null): string {
  if (last === null) {
    return "No messages yet";
  }
  if (last.kind === "photo") {
    return "Photo";
  }
  if (last.kind === "document") {
    return "PDF";
  }
  return last.body ?? "";
}

// The time shown on the row: the last message, or when the conversation started.
export function lastActivity(conversation: ConversationSummary): string {
  return conversation.last_message?.sent_at ?? conversation.accepted_at;
}

export function roleLabel(role: ConversationRole): string {
  return role === "owner" ? "You are the owner" : "You are the adopter";
}
