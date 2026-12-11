// What a confirmation dialog asks; the wording lives here so it is tested.
export type Confirmation = { title: string; message?: string };

export function unpublishConfirmation(animalName: string): Confirmation {
  return {
    title: `Unpublish ${animalName}?`,
    message: `${animalName} will no longer appear in the catalog. You can republish later.`,
  };
}

export function dismissReportConfirmation(
  animalName: string,
  kind: "listing" | "request" | "conversation" = "listing",
): Confirmation {
  if (kind === "request") {
    return {
      title: "Dismiss this report?",
      message: `The request for ${animalName} stays as it is and the report leaves the queue.`,
    };
  }
  if (kind === "conversation") {
    return {
      title: "Dismiss this report?",
      message: `The conversation for ${animalName} stays as it is and the report leaves the queue.`,
    };
  }
  return {
    title: "Dismiss this report?",
    message: `${animalName} stays listed as it is and the report leaves the queue.`,
  };
}
