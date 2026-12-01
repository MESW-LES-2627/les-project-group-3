// A visitor's Matchmaker answers, kept in a browser session cookie (ADR 0034).
// Plain TypeScript: no Next.js imports, so the cookie's options and contents can be
// tested on their own. The cookie is read and written in visitor-answers-api.ts.
import {
  ANSWER_KEYS,
  isMatchmakerAnswers,
  type MatchmakerAnswers,
} from "@/lib/matchmaker-profile";

export const VISITOR_ANSWERS_COOKIE = "patas_visitor_answers";

export type VisitorCookieOptions = {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
};

// No Expires or Max-Age: that makes it a session cookie, gone when the browser
// session ends. Secure follows the site's own URL, so http://localhost still works.
export function visitorCookieOptions(
  siteUrl: string | undefined,
): VisitorCookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: siteUrl?.startsWith("https://") ?? false,
    path: "/",
  };
}

// Only the seven answers, so nothing else a caller passes ends up in the cookie.
function onlyAnswers(answers: MatchmakerAnswers): MatchmakerAnswers {
  return Object.fromEntries(
    ANSWER_KEYS.map((key) => [key, answers[key]]),
  ) as MatchmakerAnswers;
}

export function encodeVisitorAnswers(answers: MatchmakerAnswers): string {
  return JSON.stringify(onlyAnswers(answers));
}

// The cookie comes from the browser, so it is checked on every read; anything that
// is not seven valid answers counts as no answers.
export function decodeVisitorAnswers(
  raw: string | undefined,
): MatchmakerAnswers | null {
  if (raw === undefined) {
    return null;
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  return isMatchmakerAnswers(value) ? onlyAnswers(value) : null;
}
