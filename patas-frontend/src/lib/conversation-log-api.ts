// Server-side only: the calls from the frontend to the backend's private log
// endpoints (US-38). The browser never calls FastAPI directly (ADR 0005): this runs
// on the Next.js server and adds the signed-in user's token.
//
// This file only handles HTTP. Who may read or change a log, and when, is the
// backend's.
import { UUID_PATTERN } from "@/lib/adoption-api";
import { backendUrl } from "@/lib/backend";
import {
  LOG_MESSAGES,
  isDay,
  isLogEntry,
  logProblem,
  type LogOutcome,
  type LogProblem,
  type LogResult,
} from "@/lib/conversation-log";
import { bearerToken } from "@/lib/matchmaker-api";

function logUrl(applicationId: string, entryId?: string): string {
  const base = `${backendUrl()}/applications/${encodeURIComponent(applicationId)}/log`;
  return entryId ? `${base}/${encodeURIComponent(entryId)}` : base;
}

function problem(kind: LogProblem): LogOutcome {
  return { ok: false, problem: kind, message: LOG_MESSAGES[kind] };
}

// The caller's own log. Never throws on a backend failure: the page shows the rest
// of the request anyway.
export async function getLog(applicationId: string): Promise<LogResult> {
  if (!UUID_PATTERN.test(applicationId)) {
    return { kind: "not-found" };
  }
  // redirect() throws, so this stays outside the try/catch below.
  const token = await bearerToken();
  try {
    const response = await fetch(logUrl(applicationId), {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 404) {
      return { kind: "not-found" };
    }
    if (!response.ok) {
      return { kind: "unavailable" };
    }
    const payload: unknown = await response.json();
    return Array.isArray(payload) && payload.every(isLogEntry)
      ? { kind: "ok", entries: payload }
      : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}

// One write to the log. The text and the date are checked here first, so a refused
// entry never travels further; the backend has the same rules and is the judge.
async function send(
  method: "POST" | "PUT" | "DELETE",
  url: string,
  entry: { entryDate: string; body: string } | null,
  success: number,
): Promise<LogOutcome> {
  if (entry) {
    const textProblem = logProblem(entry.body);
    if (textProblem) {
      return problem(textProblem);
    }
    if (!isDay(entry.entryDate)) {
      return problem("bad-date");
    }
  }
  const token = await bearerToken();

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(entry ? { "Content-Type": "application/json" } : {}),
      },
      body: entry
        ? JSON.stringify({ entry_date: entry.entryDate, body: entry.body })
        : undefined,
    });
  } catch {
    return problem("unavailable");
  }

  if (response.status === success) {
    return { ok: true };
  }
  if (response.status === 404) {
    return problem("not-found");
  }
  if (response.status === 409) {
    return problem("closed");
  }
  if (response.status === 422) {
    // Text and date were checked above, so only a date the backend rejects is left.
    return problem("bad-date");
  }
  return problem("unavailable");
}

export async function addLogEntry(
  applicationId: string,
  entryDate: string,
  body: string,
): Promise<LogOutcome> {
  if (!UUID_PATTERN.test(applicationId)) {
    return problem("not-found");
  }
  return send("POST", logUrl(applicationId), { entryDate, body }, 201);
}

export async function editLogEntry(
  applicationId: string,
  entryId: string,
  entryDate: string,
  body: string,
): Promise<LogOutcome> {
  if (!UUID_PATTERN.test(applicationId) || !UUID_PATTERN.test(entryId)) {
    return problem("not-found");
  }
  return send("PUT", logUrl(applicationId, entryId), { entryDate, body }, 200);
}

export async function deleteLogEntry(
  applicationId: string,
  entryId: string,
): Promise<LogOutcome> {
  if (!UUID_PATTERN.test(applicationId) || !UUID_PATTERN.test(entryId)) {
    return problem("not-found");
  }
  return send("DELETE", logUrl(applicationId, entryId), null, 204);
}
