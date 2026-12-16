// What a confirmation dialog asks; the wording lives here so it is tested.
export type Confirmation = { title: string; message?: string };

export function unpublishConfirmation(animalName: string): Confirmation {
  return {
    title: `Unpublish ${animalName}?`,
    message: `${animalName} will no longer appear in the catalog. You can republish later.`,
  };
}

const DISMISS_MESSAGES: Record<"listing" | "request" | "conversation", string> = {
  listing: "stays listed as it is",
  request: "request stays as it is",
  conversation: "conversation stays as it is",
};

export function dismissReportConfirmation(
  animalName: string,
  kind: "listing" | "request" | "conversation" = "listing",
): Confirmation {
  const subject =
    kind === "listing"
      ? `${animalName} ${DISMISS_MESSAGES.listing}`
      : `The ${kind} for ${animalName} stays as it is`;
  return {
    title: "Dismiss this report?",
    message: `${subject} and the report leaves the queue.`,
  };
}

export function suspendUserConfirmation(displayName: string): Confirmation {
  return {
    title: `Suspend ${displayName}?`,
    message:
      `${displayName} will be blocked from logging in or using the platform, ` +
      "their animals will be hidden from the catalog, their open and accepted " +
      "requests will be closed, and pending reports against them will be resolved.",
  };
}
