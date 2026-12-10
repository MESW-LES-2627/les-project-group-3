import { describe, expect, it } from "vitest";

import {
  groupConversations,
  isConversationSummary,
  lastActivity,
  lastMessagePreview,
  roleLabel,
  type ConversationSummary,
} from "@/lib/conversations";

function summary(
  id: string,
  status: string,
  last: ConversationSummary["last_message"] = null,
): ConversationSummary {
  return {
    application_id: id,
    animal_name: "Rex",
    animal_photo_url: null,
    status,
    my_role: "owner",
    other_name: "Bruno",
    other_username: "bruno",
    other_photo_url: null,
    accepted_at: "2026-12-01T09:00:00Z",
    last_message: last,
  };
}

const TEXT = {
  kind: "text",
  body: "See you Saturday",
  sent_at: "2026-12-02T10:00:00Z",
} as const;

describe("isConversationSummary", () => {
  it("accepts a row with or without a last message", () => {
    expect(isConversationSummary(summary("c1", "accepted"))).toBe(true);
    expect(isConversationSummary(summary("c1", "accepted", TEXT))).toBe(true);
  });

  it("refuses an unknown role, a malformed last message or a missing field", () => {
    expect(
      isConversationSummary({ ...summary("c1", "accepted"), my_role: "admin" }),
    ).toBe(false);
    expect(
      isConversationSummary(
        summary("c1", "accepted", {
          kind: "video",
          body: null,
          sent_at: "x",
        } as never),
      ),
    ).toBe(false);
    const missing: Partial<ConversationSummary> = summary("c1", "accepted");
    delete missing.other_name;
    expect(isConversationSummary(missing)).toBe(false);
    expect(isConversationSummary(null)).toBe(false);
  });

  it("refuses a last message that is not an object", () => {
    expect(
      isConversationSummary({
        ...summary("c1", "accepted"),
        last_message: "See you Saturday",
      }),
    ).toBe(false);
  });
});

describe("groupConversations", () => {
  it("puts accepted requests in active and every other status in ended, keeping the order", () => {
    const list = [
      summary("a1", "accepted"),
      summary("e1", "adopted"),
      summary("a2", "accepted"),
      summary("e2", "declined"),
      summary("e3", "withdrawn"),
    ];

    const { active, ended } = groupConversations(list);

    expect(active.map((c) => c.application_id)).toEqual(["a1", "a2"]);
    expect(ended.map((c) => c.application_id)).toEqual(["e1", "e2", "e3"]);
  });
});

describe("lastMessagePreview", () => {
  it("shows the text, or what kind of file was sent, or that nothing was said yet", () => {
    expect(lastMessagePreview(TEXT)).toBe("See you Saturday");
    expect(
      lastMessagePreview({ kind: "photo", body: null, sent_at: TEXT.sent_at }),
    ).toBe("Photo");
    expect(
      lastMessagePreview({
        kind: "document",
        body: null,
        sent_at: TEXT.sent_at,
      }),
    ).toBe("PDF");
    expect(lastMessagePreview(null)).toBe("No messages yet");
  });
});

describe("lastActivity", () => {
  it("is the last message's time, or when the request was accepted", () => {
    expect(lastActivity(summary("c1", "accepted", TEXT))).toBe(TEXT.sent_at);
    expect(lastActivity(summary("c1", "accepted"))).toBe(
      "2026-12-01T09:00:00Z",
    );
  });
});

describe("roleLabel", () => {
  it("names my side of the request", () => {
    expect(roleLabel("owner")).toBe("You are the owner");
    expect(roleLabel("applicant")).toBe("You are the adopter");
  });
});
