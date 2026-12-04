import { describe, expect, it } from "vitest";
import {
  NOTE_MAX,
  answerNoteProblem,
  answersAvailable,
  canWithdraw,
  filterByStatus,
  isMyApplication,
  isReceivedRequest,
  isSentRequest,
  noteProblem,
  noteProblemMessage,
  statusFilterOf,
  handoverConfirmation,
  withdrawConfirmation,
  type SentRequest,
} from "@/lib/adoption";
import type { MatchmakerAnswers } from "@/lib/matchmaker-profile";

function sent(status: string, id = "r1"): SentRequest {
  return {
    id,
    animal_id: "a1",
    animal_name: "Bolt",
    animal_photo_url: null,
    status,
    note: "I have a garden",
    owner_note: null,
    owner_confirmed_at: null,
    applicant_confirmed_at: null,
    handover_checked: [],
    accepted_at: null,
    created_at: "2026-11-01T10:00:00Z",
  };
}

const profile: MatchmakerAnswers = {
  housing: "apartment",
  time_away: "half_day",
  activity: "moderate",
  experience: "some",
  has_children: false,
  has_dogs: true,
  has_cats: false,
};

function received(concerns: unknown[] = []): Record<string, unknown> {
  return {
    id: "r1",
    animal_id: "a1",
    animal_name: "Bolt",
    animal_photo_url: null,
    applicant_name: "Bruno",
    applicant_username: "bruno",
    applicant_photo_url: null,
    applicant_bio: null,
    status: "open",
    note: "I have a garden",
    owner_note: null,
    applicant_profile: profile,
    compatibility_concerns: concerns,
    owner_confirmed_at: null,
    applicant_confirmed_at: null,
    handover_checked: [],
    accepted_at: null,
    created_at: "2026-11-01T10:00:00Z",
  };
}

describe("noteProblem", () => {
  it("rejects an empty note and one with only spaces", () => {
    expect(noteProblem("")).toBe("blank");
    expect(noteProblem("   \n ")).toBe("blank");
  });

  it("accepts a note of exactly the maximum length", () => {
    expect(noteProblem("a".repeat(NOTE_MAX))).toBeNull();
  });

  it("rejects a note one character over the maximum", () => {
    expect(noteProblem("a".repeat(NOTE_MAX + 1))).toBe("too-long");
  });

  it("counts the length after trimming, as the backend does", () => {
    expect(noteProblem(`  ${"a".repeat(NOTE_MAX)}  `)).toBeNull();
  });
});

describe("noteProblemMessage", () => {
  it("tells the person what to do for each problem", () => {
    expect(noteProblemMessage("blank")).toBe(
      "Tell the owner a little about you and your home.",
    );
    expect(noteProblemMessage("too-long")).toContain(String(NOTE_MAX));
  });
});

describe("canWithdraw", () => {
  it.each(["open", "accepted"])("allows withdrawing a %s request", (status) => {
    expect(canWithdraw(status)).toBe(true);
  });

  it.each(["declined", "withdrawn", "closed", "adopted", "unknown"])(
    "does not allow withdrawing a %s request",
    (status) => {
      expect(canWithdraw(status)).toBe(false);
    },
  );
});

describe("answersAvailable", () => {
  it("offers accept and decline for an open request", () => {
    expect(answersAvailable("open")).toEqual(["accept", "decline"]);
  });

  it("offers only decline for an accepted request", () => {
    expect(answersAvailable("accepted")).toEqual(["decline"]);
  });

  it.each(["declined", "withdrawn", "closed", "adopted", "unknown"])(
    "offers nothing for a %s request",
    (status) => {
      expect(answersAvailable(status)).toEqual([]);
    },
  );
});

describe("answerNoteProblem", () => {
  it("accepts no note and a note at the limit", () => {
    expect(answerNoteProblem("")).toBeNull();
    expect(answerNoteProblem("a".repeat(NOTE_MAX))).toBeNull();
  });

  it("refuses a note over the limit", () => {
    expect(answerNoteProblem("a".repeat(NOTE_MAX + 1))).toBe("too-long");
  });

  it("counts the trimmed note, like the backend", () => {
    expect(answerNoteProblem(`  ${"a".repeat(NOTE_MAX)}\n`)).toBeNull();
  });
});

describe("withdrawConfirmation", () => {
  it("warns that an accepted request frees the animal for others", () => {
    expect(withdrawConfirmation("Bolt", "accepted")).toEqual({
      title: "Withdraw your accepted request for Bolt?",
      message: "Bolt will be available to others again.",
    });
  });

  it("asks a plain question for an open request", () => {
    expect(withdrawConfirmation("Bolt", "open")).toEqual({
      title: "Withdraw your request for Bolt?",
    });
  });
});

describe("handoverConfirmation", () => {
  it("warns that the second confirmation completes the adoption for good", () => {
    expect(handoverConfirmation("Bolt", true)).toEqual({
      title: "Complete the adoption of Bolt?",
      message:
        "The other side has already confirmed. Bolt will be marked adopted and any other open requests will be closed. This cannot be undone.",
    });
  });

  it("explains that the first confirmation waits for the other side", () => {
    expect(handoverConfirmation("Bolt", false)).toEqual({
      title: "Confirm the handover of Bolt?",
      message: "The adoption is completed when the other side confirms too.",
    });
  });
});

describe("the ?status= filter of the requests page", () => {
  it("knows the statuses of a request", () => {
    expect(statusFilterOf("declined")).toBe("declined");
  });

  it("falls back to All for anything else", () => {
    expect(statusFilterOf(null)).toBeNull();
    expect(statusFilterOf("nonsense")).toBeNull();
    expect(statusFilterOf("")).toBeNull();
  });

  it("shows every request when there is no filter", () => {
    const requests = [sent("open", "r1"), sent("declined", "r2")];
    expect(filterByStatus(requests, null)).toEqual(requests);
  });

  it("keeps only the requests with the chosen status", () => {
    const requests = [
      sent("open", "r1"),
      sent("declined", "r2"),
      sent("open", "r3"),
    ];
    expect(filterByStatus(requests, "open").map((r) => r.id)).toEqual([
      "r1",
      "r3",
    ]);
  });
});

describe("response shape guards", () => {
  it("accepts a well-formed request I sent, with or without an owner note", () => {
    expect(isSentRequest(sent("open"))).toBe(true);
    expect(isSentRequest({ ...sent("declined"), owner_note: "Sorry" })).toBe(
      true,
    );
  });

  it("rejects a request with a missing or mistyped field", () => {
    const withoutOwnerNote: Record<string, unknown> = { ...sent("open") };
    delete withoutOwnerNote.owner_note;
    expect(isSentRequest(withoutOwnerNote)).toBe(false);
    expect(isSentRequest({ ...sent("open"), created_at: 5 })).toBe(false);
    expect(isSentRequest(null)).toBe(false);
    expect(isSentRequest("open")).toBe(false);
  });

  it("needs the animal's photo on both lists, as a URL or null (US-30)", () => {
    const photo = "https://photos.example.com/bolt.jpg";
    expect(isSentRequest({ ...sent("open"), animal_photo_url: photo })).toBe(true);
    expect(isReceivedRequest({ ...received(), animal_photo_url: photo })).toBe(
      true,
    );
    expect(isSentRequest({ ...sent("open"), animal_photo_url: 5 })).toBe(false);
    expect(isReceivedRequest({ ...received(), animal_photo_url: [photo] })).toBe(
      false,
    );
    const sentWithout: Record<string, unknown> = { ...sent("open") };
    delete sentWithout.animal_photo_url;
    expect(isSentRequest(sentWithout)).toBe(false);
    const receivedWithout = received();
    delete receivedWithout.animal_photo_url;
    expect(isReceivedRequest(receivedWithout)).toBe(false);
  });

  it("needs the list of ticked checklist items, as strings", () => {
    expect(
      isSentRequest({ ...sent("accepted"), handover_checked: ["care_notes"] }),
    ).toBe(true);
    expect(isSentRequest({ ...sent("accepted"), handover_checked: "x" })).toBe(
      false,
    );
    expect(isSentRequest({ ...sent("accepted"), handover_checked: [1] })).toBe(
      false,
    );
    const without: Record<string, unknown> = { ...sent("accepted") };
    delete without.handover_checked;
    expect(isSentRequest(without)).toBe(false);

    expect(
      isReceivedRequest({ ...received(), handover_checked: ["care_notes"] }),
    ).toBe(true);
    const withoutReceived = received();
    delete withoutReceived.handover_checked;
    expect(isReceivedRequest(withoutReceived)).toBe(false);
  });

  it("needs when the request was accepted, or null if it never was", () => {
    expect(
      isSentRequest({ ...sent("accepted"), accepted_at: "2026-11-02T10:00:00Z" }),
    ).toBe(true);
    expect(isSentRequest({ ...sent("accepted"), accepted_at: 5 })).toBe(false);
    const without: Record<string, unknown> = { ...sent("accepted") };
    delete without.accepted_at;
    expect(isSentRequest(without)).toBe(false);

    expect(
      isReceivedRequest({ ...received(), accepted_at: "2026-11-02T10:00:00Z" }),
    ).toBe(true);
    const withoutReceived = received();
    delete withoutReceived.accepted_at;
    expect(isReceivedRequest(withoutReceived)).toBe(false);
  });

  it("tracks each side's handover confirmation", () => {
    expect(
      isSentRequest({ ...sent("accepted"), owner_confirmed_at: "2026-11-02T10:00:00Z" }),
    ).toBe(true);
    expect(
      isSentRequest({ ...sent("accepted"), applicant_confirmed_at: 5 }),
    ).toBe(false);
    const withoutConfirmation: Record<string, unknown> = { ...sent("accepted") };
    delete withoutConfirmation.owner_confirmed_at;
    expect(isSentRequest(withoutConfirmation)).toBe(false);
  });

  it("accepts a well-formed received request, with or without concerns", () => {
    expect(isReceivedRequest(received())).toBe(true);
    expect(isReceivedRequest(received(["Its energy is different"]))).toBe(true);
  });

  it("accepts a received request with the owner's own reply", () => {
    expect(isReceivedRequest({ ...received(), owner_note: "Come on Saturday" })).toBe(
      true,
    );
  });

  it("rejects a received request whose owner note is missing or mistyped", () => {
    const withoutOwnerNote = received();
    delete withoutOwnerNote.owner_note;
    expect(isReceivedRequest(withoutOwnerNote)).toBe(false);
    expect(isReceivedRequest({ ...received(), owner_note: 5 })).toBe(false);
  });

  it("rejects a received request without an applicant name", () => {
    const withoutApplicantName = received();
    delete withoutApplicantName.applicant_name;
    expect(isReceivedRequest(withoutApplicantName)).toBe(false);
    expect(isReceivedRequest({ ...received(), applicant_name: 5 })).toBe(false);
  });

  it("accepts and validates the applicant photo and bio on a received request (US-28)", () => {
    expect(
      isReceivedRequest({
        ...received(),
        applicant_photo_url: "https://pub.r2.dev/users/1/bruno.jpg",
        applicant_bio: "Calm home with a fenced yard.",
      }),
    ).toBe(true);
    expect(
      isReceivedRequest({ ...received(), applicant_photo_url: 5 }),
    ).toBe(false);
    expect(isReceivedRequest({ ...received(), applicant_bio: 5 })).toBe(false);
    const withoutPhoto = received();
    delete withoutPhoto.applicant_photo_url;
    expect(isReceivedRequest(withoutPhoto)).toBe(false);
    const withoutBio = received();
    delete withoutBio.applicant_bio;
    expect(isReceivedRequest(withoutBio)).toBe(false);
  });

  it("rejects a received request without an applicant username", () => {
    const withoutUsername = received();
    delete withoutUsername.applicant_username;
    expect(isReceivedRequest(withoutUsername)).toBe(false);
    expect(isReceivedRequest({ ...received(), applicant_username: 5 })).toBe(
      false,
    );
  });

  it("rejects a received request with a missing or mistyped field", () => {
    expect(
      isReceivedRequest({ ...received(), applicant_profile: { housing: "x" } }),
    ).toBe(false);
    expect(isReceivedRequest(received(["fine", 5]))).toBe(false);
    expect(
      isReceivedRequest({ ...received(), compatibility_concerns: "none" }),
    ).toBe(false);
    expect(isReceivedRequest({ ...received(), created_at: 5 })).toBe(false);
    expect(isReceivedRequest(null)).toBe(false);
    expect(isReceivedRequest("open")).toBe(false);
  });

  it("tracks each side's handover confirmation on a received request", () => {
    expect(
      isReceivedRequest({
        ...received(),
        applicant_confirmed_at: "2026-11-02T10:00:00Z",
      }),
    ).toBe(true);
    expect(
      isReceivedRequest({ ...received(), owner_confirmed_at: 5 }),
    ).toBe(false);
    const withoutConfirmation = received();
    delete withoutConfirmation.applicant_confirmed_at;
    expect(isReceivedRequest(withoutConfirmation)).toBe(false);
  });

  it("accepts a well-formed application and rejects a mistyped one", () => {
    const application = {
      id: "x",
      animal_id: "a",
      status: "open",
      note: "n",
      owner_confirmed_at: null,
      applicant_confirmed_at: null,
    };
    expect(isMyApplication(application)).toBe(true);
    expect(isMyApplication({ ...application, note: undefined })).toBe(false);
    expect(isMyApplication({ ...application, owner_confirmed_at: 5 })).toBe(
      false,
    );
    expect(isMyApplication(undefined)).toBe(false);
  });
});
