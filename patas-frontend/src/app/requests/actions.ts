"use server";

import { revalidatePath } from "next/cache";

import {
  answerRequest,
  confirmHandover,
  getApplicationTimeline,
  setHandoverItem,
  withdrawRequest,
} from "@/lib/adoption-api";
import {
  ANSWER_MESSAGES,
  CONFIRM_HANDOVER_MESSAGES,
  TICK_MESSAGES,
  WITHDRAW_MESSAGES,
  type AnswerOutcome,
  type ConfirmHandoverOutcome,
  type TickOutcome,
  type WithdrawOutcome,
} from "@/lib/adoption";
import {
  SEND_MESSAGES,
  isQuickRequestKind,
  type MessagesResult,
  type SendOutcome,
} from "@/lib/conversation";
import {
  getMessages,
  postFile,
  postMessage,
  postQuickRequest,
} from "@/lib/conversation-api";
import { LOG_MESSAGES, type LogOutcome } from "@/lib/conversation-log";
import { markConversationRead } from "@/lib/notifications-api";
import {
  addLogEntry,
  deleteLogEntry,
  editLogEntry,
} from "@/lib/conversation-log-api";
import { HANDOVER_ITEM_KEYS } from "@/lib/handover-checklist";
import type { TimelineResult } from "@/lib/timeline";

// A Server Action is a public endpoint: the arguments are checked again here, and the
// backend is the judge.
export async function withdrawRequestAction(
  applicationId: unknown,
  animalId: unknown,
): Promise<WithdrawOutcome> {
  if (typeof applicationId !== "string" || typeof animalId !== "string") {
    return {
      ok: false,
      problem: "unavailable",
      message: WITHDRAW_MESSAGES.unavailable,
    };
  }
  const outcome = await withdrawRequest(applicationId);
  // Refresh unless the backend could not be reached: after a 404 or a 409 the page
  // was showing something stale, so it should show what is true now.
  if (outcome.ok || outcome.problem !== "unavailable") {
    revalidatePath("/requests");
    revalidatePath(`/animals/${animalId}`);
  }
  return outcome;
}

// The owner's answer to a request. Like the one above, it is a public endpoint: the
// arguments are checked again here, and the backend is the judge.
export async function answerRequestAction(
  applicationId: unknown,
  animalId: unknown,
  answer: unknown,
  note: unknown,
): Promise<AnswerOutcome> {
  if (
    typeof applicationId !== "string" ||
    typeof animalId !== "string" ||
    (answer !== "accept" && answer !== "decline") ||
    typeof note !== "string"
  ) {
    return {
      ok: false,
      problem: "unavailable",
      message: ANSWER_MESSAGES.unavailable,
    };
  }
  const outcome = await answerRequest(applicationId, answer, note);
  // Refresh unless the backend could not be reached: after a 404 or a 409 the page
  // was showing something stale, so it should show what is true now.
  if (outcome.ok || outcome.problem !== "unavailable") {
    revalidatePath("/requests");
    revalidatePath(`/animals/${animalId}`);
  }
  return outcome;
}

// US-18: the owner or applicant confirms the handover. The second confirmation
// adopts the animal, so the catalog is refreshed as well as the animal page. US-41:
// it can be confirmed from the request page too, which is refreshed as well.
export async function confirmHandoverAction(
  applicationId: unknown,
  animalId: unknown,
): Promise<ConfirmHandoverOutcome> {
  if (typeof applicationId !== "string" || typeof animalId !== "string") {
    return {
      ok: false,
      problem: "unavailable",
      message: CONFIRM_HANDOVER_MESSAGES.unavailable,
    };
  }
  const outcome = await confirmHandover(applicationId);
  // Refresh unless the backend could not be reached: after a 404 or a 409 the page
  // was showing something stale, so it should show what is true now.
  if (outcome.ok || outcome.problem !== "unavailable") {
    revalidatePath("/requests");
    revalidatePath(`/requests/${applicationId}`);
    revalidatePath(`/animals/${animalId}`);
    revalidatePath("/animals");
  }
  return outcome;
}

// US-25: either side ticks or unticks a handover checklist item. A public endpoint
// like the others: the item is checked against the known keys, and the backend is
// the judge of who may tick and when.
export async function setHandoverItemAction(
  applicationId: unknown,
  item: unknown,
  checked: unknown,
): Promise<TickOutcome> {
  if (
    typeof applicationId !== "string" ||
    typeof item !== "string" ||
    !(HANDOVER_ITEM_KEYS as readonly string[]).includes(item) ||
    typeof checked !== "boolean"
  ) {
    return {
      ok: false,
      problem: "unavailable",
      message: TICK_MESSAGES.unavailable,
    };
  }
  const outcome = await setHandoverItem(applicationId, item, checked);
  // Refresh unless the backend could not be reached: after a 404 or a 409 the page
  // was showing something stale, so it should show what is true now.
  if (outcome.ok || outcome.problem !== "unavailable") {
    revalidatePath(`/requests/${applicationId}`);
  }
  return outcome;
}

// US-21: one side writes in the conversation. A public endpoint like the others: the
// arguments are checked again here, and the backend is the judge. Nothing is
// revalidated: the chat adds the returned message itself, and the other side learns
// about it live.
export async function sendMessageAction(
  applicationId: unknown,
  body: unknown,
): Promise<SendOutcome> {
  if (typeof applicationId !== "string" || typeof body !== "string") {
    return {
      ok: false,
      problem: "unavailable",
      message: SEND_MESSAGES.unavailable,
    };
  }
  return postMessage(applicationId, body);
}

// US-23: owner sends a one-tap quick request. A public endpoint like the others:
// the arguments are checked here, and the backend enforces role and state.
export async function sendQuickRequestAction(
  applicationId: unknown,
  kind: unknown,
): Promise<SendOutcome> {
  if (typeof applicationId !== "string" || !isQuickRequestKind(kind)) {
    return {
      ok: false,
      problem: "unavailable",
      message: SEND_MESSAGES.unavailable,
    };
  }
  return postQuickRequest(applicationId, kind);
}

// US-21: the messages after the last one the page has, or all of them.
export async function loadMessagesAction(
  applicationId: unknown,
  after: unknown,
): Promise<MessagesResult> {
  if (
    typeof applicationId !== "string" ||
    (after !== null && typeof after !== "string")
  ) {
    return { kind: "unavailable" };
  }
  return getMessages(applicationId, after ?? undefined);
}

// US-22: a photo (already shrunk by the browser) or a PDF, in the form field "file".
export async function sendFileAction(
  applicationId: unknown,
  form: unknown,
): Promise<SendOutcome> {
  const file = form instanceof FormData ? form.get("file") : null;
  if (typeof applicationId !== "string" || !(file instanceof File)) {
    return {
      ok: false,
      problem: "unavailable",
      message: SEND_MESSAGES.unavailable,
    };
  }
  return postFile(applicationId, file, file.name);
}

// US-38: the private log. Public endpoints like the others: the arguments are
// checked again here, and the backend is the judge of who may write and when.
const LOG_UNAVAILABLE: LogOutcome = {
  ok: false,
  problem: "unavailable",
  message: LOG_MESSAGES.unavailable,
};

// Refresh unless the backend could not be reached: after a 404 or a 409 the page
// was showing something stale, so it should show what is true now.
function refreshLog(applicationId: string, outcome: LogOutcome): LogOutcome {
  if (outcome.ok || outcome.problem !== "unavailable") {
    revalidatePath(`/requests/${applicationId}`);
  }
  return outcome;
}

export async function addLogEntryAction(
  applicationId: unknown,
  entryDate: unknown,
  body: unknown,
): Promise<LogOutcome> {
  if (
    typeof applicationId !== "string" ||
    typeof entryDate !== "string" ||
    typeof body !== "string"
  ) {
    return LOG_UNAVAILABLE;
  }
  return refreshLog(
    applicationId,
    await addLogEntry(applicationId, entryDate, body),
  );
}

export async function editLogEntryAction(
  applicationId: unknown,
  entryId: unknown,
  entryDate: unknown,
  body: unknown,
): Promise<LogOutcome> {
  if (
    typeof applicationId !== "string" ||
    typeof entryId !== "string" ||
    typeof entryDate !== "string" ||
    typeof body !== "string"
  ) {
    return LOG_UNAVAILABLE;
  }
  return refreshLog(
    applicationId,
    await editLogEntry(applicationId, entryId, entryDate, body),
  );
}

export async function deleteLogEntryAction(
  applicationId: unknown,
  entryId: unknown,
): Promise<LogOutcome> {
  if (typeof applicationId !== "string" || typeof entryId !== "string") {
    return LOG_UNAVAILABLE;
  }
  return refreshLog(applicationId, await deleteLogEntry(applicationId, entryId));
}

// US-42: entering a conversation reads its "new message" notification. Returns the
// unread count for the header, or null when it could not be done (the bell then
// catches up on the next page change). No revalidatePath: it would draw the whole
// request page again, and the bell hears the count through the tab's bus.
export async function markConversationReadAction(
  applicationId: unknown,
): Promise<number | null> {
  if (typeof applicationId !== "string") {
    return null;
  }
  const outcome = await markConversationRead(applicationId);
  return outcome.kind === "ok" ? outcome.unreadCount : null;
}

// US-26: load the chronological timeline of one request when expanded.
export async function loadTimelineAction(
  applicationId: unknown,
): Promise<TimelineResult> {
  if (typeof applicationId !== "string") {
    return { kind: "unavailable" };
  }
  return getApplicationTimeline(applicationId);
}
