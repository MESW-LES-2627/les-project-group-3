"use client";

import { useEffect, useState } from "react";

import { ChosenUsernameNotice } from "@/components/chosen-username-notice";
import type { ClaimResult } from "@/lib/chosen-username";

type Props = {
  readonly username: string;
  readonly action: () => Promise<ClaimResult>;
};

// Claims the username chosen at sign-up once the confirmation page opens, through a
// Server Action rather than while the page renders on the server.
export function ClaimChosenUsername({ username, action }: Props) {
  const [result, setResult] = useState<ClaimResult | null>(null);

  useEffect(() => {
    // The claim happens once: if the effect runs twice (React's development mode),
    // the second answer is "skipped" and must not hide the first.
    void action().then((outcome) => {
      setResult((earlier) =>
        earlier && earlier.status !== "skipped" ? earlier : outcome,
      );
    });
  }, [action]);

  if (!result) {
    return <p className="text-sm text-neutral-700">Saving your username @{username}…</p>;
  }
  return <ChosenUsernameNotice result={result} />;
}
