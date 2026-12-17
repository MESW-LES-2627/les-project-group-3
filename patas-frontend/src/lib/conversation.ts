import {
  isReceivedRequest,
  isSentRequest,
  type ReceivedRequest,
  type SentRequest,
} from "@/lib/adoption";

// The request a conversation page is about, seen from the caller's side, as
// GET /applications/{id} answers it (US-43).
export type ConversationRequest =
  | { role: "applicant"; request: SentRequest }
  | { role: "owner"; request: ReceivedRequest };

export type ConversationRequestResult =
  | { kind: "ok"; conversation: ConversationRequest }
  | { kind: "not-found" }
  | { kind: "unavailable" };

// The role says which shape the request has, so each is checked with its own guard.
export function isConversationRequest(
  value: unknown,
): value is ConversationRequest {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { role, request } = value as Record<string, unknown>;
  if (role === "owner") {
    return isReceivedRequest(request);
  }
  return role === "applicant" && isSentRequest(request);
}

// US-18, US-41: what the caller can still do about the handover, on the Requests lists
// and on the request page. Only an accepted request is handed over, and each side
// confirms once.
export type HandoverStep =
  | { kind: "none" }
  | { kind: "waiting"; waitingFor: "owner" | "adopter" }
  | { kind: "confirm"; otherSideConfirmed: boolean };

export function handoverStep({
  role,
  request,
}: ConversationRequest): HandoverStep {
  if (request.status !== "accepted") {
    return { kind: "none" };
  }
  const [mine, theirs] =
    role === "owner"
      ? [request.owner_confirmed_at, request.applicant_confirmed_at]
      : [request.applicant_confirmed_at, request.owner_confirmed_at];
  if (mine !== null) {
    return {
      kind: "waiting",
      waitingFor: role === "owner" ? "adopter" : "owner",
    };
  }
  return { kind: "confirm", otherSideConfirmed: theirs !== null };
}

// US-21: the messages of a conversation.

export const MESSAGE_MAX = 2000;

// US-22: a message is text or one file (a photo or a PDF).
export const FILE_MAX_BYTES = 4 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
// What the file picker offers; the backend checks the bytes anyway.
export const FILE_TYPES = [...PHOTO_TYPES, "application/pdf"] as const;

export type MessageKind = "text" | "photo" | "document";

export type ChatFile = {
  name: string;
  size: number;
  content_type: string;
  // False once the request ended without an adoption: the file no longer opens.
  available: boolean;
};

export type ChatMessage = {
  id: string;
  application_id: string;
  sender_id: string;
  sender_name: string;
  sender_username: string;
  kind: MessageKind;
  body: string | null;
  file: ChatFile | null;
  sent_at: string;
};

const MESSAGE_FIELDS = [
  "id",
  "application_id",
  "sender_id",
  "sender_name",
  "sender_username",
  "sent_at",
] as const;

const KINDS: readonly string[] = ["text", "photo", "document"];

function isChatFile(value: unknown): value is ChatFile {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const file = value as Record<string, unknown>;
  return (
    typeof file.name === "string" &&
    typeof file.size === "number" &&
    typeof file.content_type === "string" &&
    typeof file.available === "boolean"
  );
}

export function isChatMessage(value: unknown): value is ChatMessage {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const message = value as Record<string, unknown>;
  if (!MESSAGE_FIELDS.every((field) => typeof message[field] === "string")) {
    return false;
  }
  if (typeof message.kind !== "string" || !KINDS.includes(message.kind)) {
    return false;
  }
  // Text, or one file: never both, never neither (the backend's rule too).
  return message.kind === "text"
    ? typeof message.body === "string" && message.file === null
    : message.body === null && isChatFile(message.file);
}

export function isPhotoType(type: string): boolean {
  return (PHOTO_TYPES as readonly string[]).includes(type);
}

// The same rules as the backend, so the person sees the problem before sending.
export function fileProblem(file: {
  type: string;
  size: number;
}): "file-type" | "file-too-big" | null {
  if (file.size === 0 || !(FILE_TYPES as readonly string[]).includes(file.type)) {
    return "file-type";
  }
  return file.size > FILE_MAX_BYTES ? "file-too-big" : null;
}

// Our own link: the file comes through Patas, never from the storage address.
export function attachmentUrl(applicationId: string, messageId: string): string {
  return `/api/attachments/${encodeURIComponent(applicationId)}/${encodeURIComponent(messageId)}`;
}

export function formatFileSize(bytes: number): string {
  const megabyte = 1024 * 1024;
  return bytes < megabyte
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / megabyte).toFixed(1)} MB`;
}

// The same rules as the backend, so the person sees the problem before sending.
export function messageProblem(body: string): "blank" | "too-long" | null {
  const trimmed = body.trim();
  if (trimmed.length === 0) {
    return "blank";
  }
  return trimmed.length > MESSAGE_MAX ? "too-long" : null;
}

// Messages arrive from three places (the page load, the answer to a send, the live
// fetch), sometimes twice: keep one of each, oldest first, in the backend's order.
export function mergeMessages(
  current: readonly ChatMessage[],
  incoming: readonly ChatMessage[],
): ChatMessage[] {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) {
    byId.set(message.id, message);
  }
  return [...byId.values()].sort((a, b) => {
    const byTime = Date.parse(a.sent_at) - Date.parse(b.sent_at);
    if (byTime !== 0) {
      return byTime;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

// The chat's messages and how far it has fetched from Patas. The cursor moves only
// with what a fetch returned (complete up to its last message), never with the
// answer to my own send: the other side's message saved just before mine would
// otherwise be skipped by the next "after".
export type ChatState = { messages: ChatMessage[]; cursor: string | null };

export function withFetched(
  state: ChatState,
  fetched: readonly ChatMessage[],
): ChatState {
  return {
    messages: mergeMessages(state.messages, fetched),
    cursor: fetched.at(-1)?.id ?? state.cursor,
  };
}

export function withSent(state: ChatState, sent: ChatMessage): ChatState {
  return { messages: mergeMessages(state.messages, [sent]), cursor: state.cursor };
}

// A request accepted at some point has a conversation, even after it ends.
export function hasConversation(request: {
  accepted_at: string | null;
}): boolean {
  return request.accepted_at !== null;
}

// Only while accepted: after that the conversation is read-only.
export function canSend(status: string): boolean {
  return status === "accepted";
}

export type SendProblem =
  | "blank"
  | "too-long"
  | "not-found"
  | "closed"
  | "file-type"
  | "file-too-big"
  | "forbidden"
  | "unavailable";

export const SEND_MESSAGES: Record<SendProblem, string> = {
  blank: "Write something first.",
  "too-long": `A message can have at most ${MESSAGE_MAX} characters.`,
  "not-found": "This conversation could not be found.",
  closed: "This request has ended. Messages can no longer be sent.",
  "file-type": "Only photos (JPEG, PNG, WebP) or PDF files can be sent.",
  "file-too-big": "A file can have at most 4 MB.",
  forbidden: "Only the owner can send quick requests.",
  unavailable: "We could not send that right now. Please try again.",
};

export type SendOutcome =
  | { ok: true; message: ChatMessage }
  | { ok: false; problem: SendProblem; message: string };

export type SendAction = (
  applicationId: string,
  body: string,
) => Promise<SendOutcome>;

export type SendFileAction = (
  applicationId: string,
  form: FormData,
) => Promise<SendOutcome>;

export type MessagesResult =
  | { kind: "ok"; messages: ChatMessage[] }
  | { kind: "not-found" }
  | { kind: "unavailable" };

export type LoadMessagesAction = (
  applicationId: string,
  after: string | null,
) => Promise<MessagesResult>;

// US-23: owner one-tap quick requests in an accepted conversation.
export const QUICK_REQUEST_KINDS = [
  "home_photos",
  "other_pets_photos",
  "meeting",
] as const;

export type QuickRequestKind = (typeof QUICK_REQUEST_KINDS)[number];

export const QUICK_REQUEST_OPTIONS: readonly {
  kind: QuickRequestKind;
  label: string;
}[] = [
  { kind: "home_photos", label: "Photos of your home" },
  { kind: "other_pets_photos", label: "Photos of your other pets" },
  { kind: "meeting", label: "Schedule a meeting" },
];

export function isQuickRequestKind(value: unknown): value is QuickRequestKind {
  return (
    typeof value === "string" &&
    (QUICK_REQUEST_KINDS as readonly string[]).includes(value)
  );
}

export type SendQuickRequestAction = (
  applicationId: string,
  kind: QuickRequestKind,
) => Promise<SendOutcome>;
