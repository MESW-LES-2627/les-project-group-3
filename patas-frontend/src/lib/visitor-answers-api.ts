// Server-side only: reads and writes a visitor's Matchmaker answers in their session
// cookie (ADR 0034). The cookie is httpOnly, so the browser's scripts never see it,
// and nothing here sends the answers to the backend to be stored.
import { cookies } from "next/headers";

import type { MatchmakerAnswers } from "@/lib/matchmaker-profile";
import {
  VISITOR_ANSWERS_COOKIE,
  decodeVisitorAnswers,
  encodeVisitorAnswers,
  visitorCookieOptions,
} from "@/lib/visitor-answers";

export async function readVisitorAnswers(): Promise<MatchmakerAnswers | null> {
  return decodeVisitorAnswers(
    (await cookies()).get(VISITOR_ANSWERS_COOKIE)?.value,
  );
}

// Only from a Server Action: Next.js lets nothing else set a cookie.
export async function keepVisitorAnswers(
  answers: MatchmakerAnswers,
): Promise<MatchmakerAnswers> {
  const value = encodeVisitorAnswers(answers);
  (await cookies()).set(
    VISITOR_ANSWERS_COOKIE,
    value,
    visitorCookieOptions(process.env.BETTER_AUTH_URL),
  );
  return JSON.parse(value) as MatchmakerAnswers;
}

// Same options as when it was set: a cookie is only removed when its path matches.
export async function forgetVisitorAnswers(): Promise<void> {
  (await cookies()).delete({
    name: VISITOR_ANSWERS_COOKIE,
    ...visitorCookieOptions(process.env.BETTER_AUTH_URL),
  });
}
