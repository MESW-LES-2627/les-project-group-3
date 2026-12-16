import { describe, expect, it } from "vitest";

import {
  dismissReportConfirmation,
  suspendUserConfirmation,
  unpublishConfirmation,
} from "@/lib/confirmation";

describe("unpublishConfirmation", () => {
  it("names the animal and says it can be republished", () => {
    expect(unpublishConfirmation("Rex")).toEqual({
      title: "Unpublish Rex?",
      message: "Rex will no longer appear in the catalog. You can republish later.",
    });
  });
});

describe("dismissReportConfirmation", () => {
  it("says the listing stays and the report leaves the queue", () => {
    expect(dismissReportConfirmation("Rex")).toEqual({
      title: "Dismiss this report?",
      message: "Rex stays listed as it is and the report leaves the queue.",
    });
  });
});

describe("suspendUserConfirmation", () => {
  it("names the user and explains the effects of suspension", () => {
    const confirmation = suspendUserConfirmation("Bruno");
    expect(confirmation.title).toBe("Suspend Bruno?");
    expect(confirmation.message).toContain("blocked from logging in");
    expect(confirmation.message).toContain("hidden from the catalog");
    expect(confirmation.message).toContain("open and accepted requests will be closed");
  });
});
