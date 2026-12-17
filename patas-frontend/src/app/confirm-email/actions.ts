"use server";

import { headers } from "next/headers";

import { auth, chosenUsernames } from "@/lib/auth";
import type { ClaimResult } from "@/lib/chosen-username";
import { updateMe } from "@/lib/username-api";

// US-45 (ADR 0048): the username chosen at sign-up waits with the address until the
// confirmed account is first used: on this page after the link, or at a log-in.
export async function claimChosenUsername(): Promise<ClaimResult> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return { status: "skipped" };
  }
  const usernames = await chosenUsernames();
  return usernames.claimFor(session.user, (username) => updateMe({ username }));
}
