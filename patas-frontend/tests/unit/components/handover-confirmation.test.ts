import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Not what these tests are about, and it reaches for the browser.
vi.mock("@/components/confirm-dialog", () => ({ ConfirmDialog: () => null }));

import { HandoverConfirmation } from "@/components/adoption/handover-confirmation";
import type { ConversationRequest } from "@/lib/conversation";

const WHEN = "2026-12-22T10:00:00Z";

function shown(
  status: string,
  confirmed: { owner?: boolean; applicant?: boolean } = {},
): string {
  const conversation = {
    role: "applicant",
    request: {
      id: "request-1",
      animal_id: "animal-1",
      animal_name: "Bolota",
      status,
      owner_confirmed_at: confirmed.owner ? WHEN : null,
      applicant_confirmed_at: confirmed.applicant ? WHEN : null,
    },
  } as ConversationRequest;
  return renderToStaticMarkup(
    createElement(HandoverConfirmation, {
      conversation,
      action: async () => ({ ok: true as const }),
    }),
  );
}

// The left screw is the owner's confirmation, the right one the applicant's.
describe("HandoverConfirmation, as the applicant", () => {
  it("asks to confirm when nobody has", () => {
    const markup = shown("accepted");
    expect(markup).toContain('data-hung="none"');
    expect(markup).toContain("Nobody has confirmed the handover yet");
    expect(markup).toContain("Confirm handover</button>");
  });

  it("asks to complete it when the owner has confirmed", () => {
    const markup = shown("accepted", { owner: true });
    expect(markup).toContain('data-hung="left"');
    expect(markup).toContain("The other side has confirmed the handover");
    expect(markup).toContain("Confirm handover</button>");
  });

  it("waits for the owner once I have confirmed", () => {
    const markup = shown("accepted", { applicant: true });
    expect(markup).toContain('data-hung="right"');
    expect(markup).toContain("Waiting for the owner");
    expect(markup).not.toContain("<button");
  });

  it("shows a settled plate and nothing to do after the adoption", () => {
    const markup = shown("adopted", { owner: true, applicant: true });
    expect(markup).toContain('data-hung="both"');
    expect(markup).toContain("Bolota is home");
    expect(markup).not.toContain("<button");
  });

  it("shows nothing for a request that is not at the handover", () => {
    expect(shown("open")).toBe("");
    expect(shown("declined")).toBe("");
  });
});
