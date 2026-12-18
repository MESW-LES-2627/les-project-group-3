// Server-side only: the call from the frontend to the backend's list of my
// conversations (US-43). The browser never calls FastAPI directly (ADR 0005).
import { backendUrl } from "@/lib/backend";
import {
  isConversationSummary,
  type ConversationsResult,
} from "@/lib/conversations";
import { bearerToken } from "@/lib/matchmaker-api";

export async function getConversations(): Promise<ConversationsResult> {
  // redirect() throws, so this stays outside the try/catch below.
  const token = await bearerToken();

  try {
    const response = await fetch(`${backendUrl()}/me/conversations`, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      return { kind: "unavailable" };
    }
    const payload: unknown = await response.json();
    return Array.isArray(payload) && payload.every(isConversationSummary)
      ? { kind: "ok", conversations: payload }
      : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}
