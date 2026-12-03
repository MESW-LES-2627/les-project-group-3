import { describe, expect, it } from "vitest";

import {
  dismissReportConfirmation,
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
