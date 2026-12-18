import { describe, expect, it } from "vitest";

import type { ReceivedRequest, SentRequest } from "@/lib/adoption";
import {
  FILE_MAX_BYTES,
  MESSAGE_MAX,
  attachmentUrl,
  canSend,
  fileProblem,
  formatFileSize,
  handoverStep,
  isPhotoType,
  hasConversation,
  isChatMessage,
  isConversationRequest,
  mergeMessages,
  messageProblem,
  withFetched,
  withSent,
  type ChatMessage,
} from "@/lib/conversation";

function sent(id: string): SentRequest {
  return {
    id,
    animal_id: "a1",
    animal_name: "Rex",
    animal_photo_url: null,
    status: "accepted",
    note: "I have a garden",
    owner_note: null,
    owner_confirmed_at: null,
    applicant_confirmed_at: null,
    handover_checked: [],
    accepted_at: null,
    created_at: "2026-11-01T10:00:00Z",
  };
}

function received(id: string): ReceivedRequest {
  return {
    id,
    animal_id: "a2",
    animal_name: "Bolt",
    animal_photo_url: null,
    applicant_name: "Bruno",
    applicant_username: "bruno",
    applicant_photo_url: null,
    applicant_bio: null,
    status: "accepted",
    note: "I have a garden",
    owner_note: null,
    applicant_profile: {
      housing: "apartment",
      time_away: "half_day",
      activity: "moderate",
      experience: "some",
      has_children: false,
      has_dogs: true,
      has_cats: false,
    },
    compatibility_concerns: [],
    owner_confirmed_at: null,
    applicant_confirmed_at: null,
    handover_checked: [],
    accepted_at: null,
    created_at: "2026-11-01T10:00:00Z",
  };
}

describe("isConversationRequest", () => {
  it("accepts a request I sent with me as the applicant", () => {
    expect(
      isConversationRequest({ role: "applicant", request: sent("r1") }),
    ).toBe(true);
  });

  it("accepts a request I received with me as the owner", () => {
    expect(isConversationRequest({ role: "owner", request: received("r2") })).toBe(
      true,
    );
  });

  it("refuses a request whose shape does not match the role", () => {
    expect(isConversationRequest({ role: "owner", request: sent("r1") })).toBe(
      false,
    );
  });

  it("refuses an unknown role or something that is not an object", () => {
    expect(isConversationRequest({ role: "admin", request: sent("r1") })).toBe(
      false,
    );
    expect(isConversationRequest(null)).toBe(false);
    expect(isConversationRequest("r1")).toBe(false);
  });
});

describe("handoverStep (US-41: confirm from the request page)", () => {
  const AT = "2026-12-01T10:00:00Z";

  it("offers to confirm an accepted request nobody confirmed yet", () => {
    expect(handoverStep({ role: "owner", request: received("r2") })).toEqual({
      kind: "confirm",
      otherSideConfirmed: false,
    });
    expect(handoverStep({ role: "applicant", request: sent("r1") })).toEqual({
      kind: "confirm",
      otherSideConfirmed: false,
    });
  });

  it("says the other side confirmed, so mine completes the adoption", () => {
    const owner = { ...received("r2"), applicant_confirmed_at: AT };
    const applicant = { ...sent("r1"), owner_confirmed_at: AT };

    expect(handoverStep({ role: "owner", request: owner })).toEqual({
      kind: "confirm",
      otherSideConfirmed: true,
    });
    expect(handoverStep({ role: "applicant", request: applicant })).toEqual({
      kind: "confirm",
      otherSideConfirmed: true,
    });
  });

  it("waits for the other side once I confirmed", () => {
    const owner = { ...received("r2"), owner_confirmed_at: AT };
    const applicant = { ...sent("r1"), applicant_confirmed_at: AT };

    expect(handoverStep({ role: "owner", request: owner })).toEqual({
      kind: "waiting",
      waitingFor: "adopter",
    });
    expect(handoverStep({ role: "applicant", request: applicant })).toEqual({
      kind: "waiting",
      waitingFor: "owner",
    });
  });

  it.each(["open", "declined", "withdrawn", "closed", "adopted"])(
    "has nothing to confirm on a request that is %s",
    (status) => {
      expect(
        handoverStep({ role: "owner", request: { ...received("r2"), status } }),
      ).toEqual({ kind: "none" });
      expect(
        handoverStep({ role: "applicant", request: { ...sent("r1"), status } }),
      ).toEqual({ kind: "none" });
    },
  );
});

function message(id: string, sent_at: string, body = "Hi"): ChatMessage {
  return {
    id,
    application_id: "r1",
    sender_id: "u1",
    sender_name: "Bruno",
    sender_username: "bruno",
    kind: "text",
    body,
    file: null,
    sent_at,
  };
}

describe("messageProblem", () => {
  it("refuses an empty message and one with only spaces", () => {
    expect(messageProblem("")).toBe("blank");
    expect(messageProblem("  \n\t ")).toBe("blank");
  });

  it("accepts exactly 2000 characters and refuses 2001", () => {
    expect(MESSAGE_MAX).toBe(2000);
    expect(messageProblem("a".repeat(2000))).toBeNull();
    expect(messageProblem("a".repeat(2001))).toBe("too-long");
  });

  it("counts the message without the spaces around it, like the backend", () => {
    expect(messageProblem(`  ${"a".repeat(2000)}  `)).toBeNull();
  });
});

describe("mergeMessages", () => {
  it("keeps one copy of a message that arrives twice (the sender's own echo)", () => {
    const mine = message("m1", "2026-11-26T10:00:00Z");

    expect(mergeMessages([mine], [mine])).toEqual([mine]);
  });

  it("puts messages that arrive out of order back in the order they were sent", () => {
    const first = message("m1", "2026-11-26T10:00:00Z");
    const second = message("m2", "2026-11-26T10:01:00Z");
    const third = message("m3", "2026-11-26T10:02:00Z");

    expect(mergeMessages([third], [second, first])).toEqual([first, second, third]);
  });

  it("orders two messages sent at the same instant by id, like the backend", () => {
    const b = message("b", "2026-11-26T10:00:00Z");
    const a = message("a", "2026-11-26T10:00:00Z");

    expect(mergeMessages([b], [a]).map((m) => m.id)).toEqual(["a", "b"]);
  });

  it("does not change the list it was given", () => {
    const current = [message("m2", "2026-11-26T10:01:00Z")];

    mergeMessages(current, [message("m1", "2026-11-26T10:00:00Z")]);

    expect(current.map((m) => m.id)).toEqual(["m2"]);
  });
});

describe("isChatMessage", () => {
  it("accepts a message as the backend sends it", () => {
    expect(isChatMessage(message("m1", "2026-11-26T10:00:00Z"))).toBe(true);
  });

  it("refuses one with a missing or mistyped field", () => {
    const without: Record<string, unknown> = {
      ...message("m1", "2026-11-26T10:00:00Z"),
    };
    delete without.body;
    expect(isChatMessage(without)).toBe(false);
    expect(
      isChatMessage({ ...message("m1", "2026-11-26T10:00:00Z"), sent_at: 1 }),
    ).toBe(false);
    expect(isChatMessage(null)).toBe(false);
  });
});

describe("hasConversation and canSend", () => {
  it("a request accepted at some point has a conversation, even after it ended", () => {
    expect(hasConversation({ accepted_at: "2026-11-02T10:00:00Z" })).toBe(true);
    expect(hasConversation({ accepted_at: null })).toBe(false);
  });

  it("only an accepted request can be written to", () => {
    expect(canSend("accepted")).toBe(true);
    for (const status of ["open", "declined", "withdrawn", "closed", "adopted"]) {
      expect(canSend(status)).toBe(false);
    }
  });
});

describe("withSent and withFetched (how far the chat has fetched)", () => {
  const m0 = message("m0", "2026-11-26T10:00:00Z");
  const m1 = message("m1", "2026-11-26T10:01:00Z", "from Ana");
  const m2 = message("m2", "2026-11-26T10:02:00Z", "from Bruno");

  it("adds my own message without moving how far the chat has fetched", () => {
    const state = withSent({ messages: [m0], cursor: "m0" }, m2);

    expect(state.messages.map((m) => m.id)).toEqual(["m0", "m2"]);
    expect(state.cursor).toBe("m0");
  });

  it("still gets the other side's message sent just before mine", () => {
    // Ana's m1 was saved just before Bruno's m2, but Bruno's answer to his own send
    // arrived first: the next fetch must still ask from m0, and so bring m1.
    const afterSend = withSent({ messages: [m0], cursor: "m0" }, m2);

    const afterFetch = withFetched(afterSend, [m1, m2]);

    expect(afterFetch.messages.map((m) => m.id)).toEqual(["m0", "m1", "m2"]);
    expect(afterFetch.cursor).toBe("m2");
  });

  it("keeps the cursor when a fetch brings nothing new", () => {
    expect(withFetched({ messages: [m0], cursor: "m0" }, []).cursor).toBe("m0");
  });
});

// US-22: photos and PDFs in the conversation.

const photoMessage = {
  id: "m9",
  application_id: "r1",
  sender_id: "u1",
  sender_name: "Bruno",
  sender_username: "bruno",
  kind: "photo",
  body: null,
  file: {
    name: "garden.jpg",
    size: 48213,
    content_type: "image/jpeg",
    available: true,
  },
  sent_at: "2026-11-30T10:00:00Z",
};

describe("isChatMessage with files", () => {
  it("accepts a photo or a document as the backend sends it", () => {
    expect(isChatMessage(photoMessage)).toBe(true);
    expect(
      isChatMessage({
        ...photoMessage,
        kind: "document",
        file: { ...photoMessage.file, content_type: "application/pdf" },
      }),
    ).toBe(true);
  });

  it("refuses a message that mixes or misses its text and its file", () => {
    expect(isChatMessage({ ...photoMessage, file: null })).toBe(false);
    expect(isChatMessage({ ...photoMessage, body: "hi" })).toBe(false);
    expect(
      isChatMessage({ ...message("m1", "2026-11-26T10:00:00Z"), body: null }),
    ).toBe(false);
    expect(
      isChatMessage({
        ...message("m1", "2026-11-26T10:00:00Z"),
        file: photoMessage.file,
      }),
    ).toBe(false);
  });

  it("refuses an unknown kind or a file without its fields", () => {
    expect(isChatMessage({ ...photoMessage, kind: "video" })).toBe(false);
    const withoutAvailable: Record<string, unknown> = { ...photoMessage.file };
    delete withoutAvailable.available;
    expect(isChatMessage({ ...photoMessage, file: withoutAvailable })).toBe(
      false,
    );
    expect(
      isChatMessage({ ...photoMessage, file: { ...photoMessage.file, size: "1" } }),
    ).toBe(false);
  });
});

describe("fileProblem", () => {
  it("accepts photos and PDFs", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp", "application/pdf"]) {
      expect(fileProblem({ type, size: 1000 })).toBeNull();
    }
  });

  it("refuses any other type, like the backend", () => {
    for (const type of ["image/svg+xml", "image/gif", "text/plain", ""]) {
      expect(fileProblem({ type, size: 1000 })).toBe("file-type");
    }
  });

  it("accepts exactly 4 MB and refuses one byte more", () => {
    expect(fileProblem({ type: "application/pdf", size: FILE_MAX_BYTES })).toBeNull();
    expect(fileProblem({ type: "application/pdf", size: FILE_MAX_BYTES + 1 })).toBe(
      "file-too-big",
    );
  });

  it("refuses an empty file", () => {
    expect(fileProblem({ type: "application/pdf", size: 0 })).toBe("file-type");
  });
});

describe("formatFileSize", () => {
  it("shows kilobytes under a megabyte and megabytes above", () => {
    expect(formatFileSize(820 * 1024)).toBe("820 KB");
    expect(formatFileSize(200)).toBe("1 KB");
    expect(formatFileSize(1.4 * 1024 * 1024)).toBe("1.4 MB");
  });
});

describe("attachmentUrl", () => {
  it("is our own link, never the storage address", () => {
    expect(attachmentUrl("r1", "m9")).toBe("/api/attachments/r1/m9");
  });
});

describe("isPhotoType", () => {
  it("knows which files the browser should shrink before sending", () => {
    expect(isPhotoType("image/jpeg")).toBe(true);
    expect(isPhotoType("image/png")).toBe(true);
    expect(isPhotoType("image/webp")).toBe(true);
    expect(isPhotoType("application/pdf")).toBe(false);
    expect(isPhotoType("image/svg+xml")).toBe(false);
  });
});
