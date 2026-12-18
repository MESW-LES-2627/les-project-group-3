import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: vi.fn(), getToken: vi.fn() } },
}));
vi.mock("@/lib/reports-api", () => ({
  getPlatformAdminStatus: vi.fn(),
}));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { getPlatformAdminStatus } from "@/lib/reports-api";
import {
  PlatformAdminReportsNavigation,
  SiteHeader,
  ReportsNavigationLink,
} from "@/components/site-header";
import {
  ReportReview,
  ReportsLoading,
  type AdminReportsTab,
} from "@/components/admin-reports/report-review";

function markup(element: ReactElement) {
  return renderToStaticMarkup(element);
}

const listing = {
  id: "listing-report",
  reason: "Unsafe listing",
  created_at: "2026-12-01T10:00:00Z",
  reporter: {
    id: "reporter-id",
    display_name: "Pat Reporter",
    username: "pat",
  },
  animal_id: "animal-id",
  animal_name: "Milo",
};

const reportedUser = {
  id: "reported-user-id",
  display_name: "Bruno Owner",
  username: "bruno",
};

const reportedUserCounts = {
  user_id: "reported-user-id",
  total: 6,
  pending: 3,
  resolved: 2,
  dismissed: 1,
};

const request = {
  id: "request-report",
  reason: "Inaccurate request",
  created_at: "2026-12-01T11:00:00Z",
  reporter: {
    id: "reporter-id",
    display_name: "Pat Reporter",
    username: "pat",
  },
  reported_user: reportedUser,
  applicant_note: "I can provide a quiet home.",
  owner_note: "Please confirm the garden is secure.",
  animal_name: "Milo",
  application_status: "accepted",
};

const messageReport = {
  id: "message-report",
  reason: "Inappropriate conversation",
  created_at: "2026-12-01T12:00:00Z",
  reporter: {
    id: "reporter-id",
    display_name: "Pat Reporter",
    username: "pat",
  },
  animal_name: "Milo",
};

const messages = [
  {
    id: "text-message",
    kind: "text" as const,
    body: "First message in the conversation.",
    sender: {
      id: "sender-one",
      display_name: "Alex Sender",
      username: "alex",
    },
    sent_at: "2026-12-01T09:00:00Z",
    file_name: null,
    file_size: null,
    content_type: null,
    attachment_url: null,
  },
  {
    id: "photo-message",
    kind: "photo" as const,
    body: null,
    sender: {
      id: "sender-two",
      display_name: "Sam Sender",
      username: "sam",
    },
    sent_at: "2026-12-01T09:01:00Z",
    file_name: "garden.jpg",
    file_size: 2048,
    content_type: "image/jpeg",
    attachment_url:
      "/admin/reports/messages/message-report/files/photo-message",
  },
  {
    id: "document-message",
    kind: "document" as const,
    body: null,
    sender: {
      id: "sender-one",
      display_name: "Alex Sender",
      username: "alex",
    },
    sent_at: "2026-12-01T09:02:00Z",
    file_name: "proof.pdf",
    file_size: 4096,
    content_type: "application/pdf",
    attachment_url:
      "/admin/reports/messages/message-report/files/document-message",
  },
];

describe("ReportsNavigationLink", () => {
  it("shows Reports only to signed-in platform admins", () => {
    expect(
      markup(
        createElement(ReportsNavigationLink, {
          signedIn: true,
          isPlatformAdmin: true,
        }),
      ),
    ).toContain('href="/admin/reports"');

    for (const props of [
      { signedIn: true, isPlatformAdmin: false },
      { signedIn: false, isPlatformAdmin: false },
      { signedIn: false, isPlatformAdmin: true },
    ]) {
      expect(markup(createElement(ReportsNavigationLink, props))).toBe("");
    }
  });
});

describe("SiteHeader admin status", () => {
  it("does not fail to render when the backend cannot verify admin status", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValueOnce({
      user: { name: "Pat" },
    } as never);
    vi.mocked(auth.api.getToken).mockResolvedValueOnce({
      token: "test-token",
    } as never);
    vi.mocked(headers).mockResolvedValueOnce(new Headers());
    vi.mocked(getPlatformAdminStatus).mockRejectedValueOnce(
      new Error("Unable to verify platform admin status: service unavailable"),
    );

    await expect(SiteHeader()).resolves.toMatchObject({ type: "header" });
    expect(getPlatformAdminStatus).not.toHaveBeenCalled();
  });

  it("hides the optional Reports link and logs when admin verification fails", async () => {
    const error = new Error(
      "Unable to verify platform admin status: service unavailable",
    );
    vi.mocked(getPlatformAdminStatus).mockRejectedValueOnce(error);
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      PlatformAdminReportsNavigation({ token: "test-token" }),
    ).resolves.toBeNull();
    expect(logError).toHaveBeenCalledWith(
      "Unable to verify platform admin status for navigation",
      error,
    );
    logError.mockRestore();
  });
});

describe("ReportReview states", () => {
  it.each(["listings", "requests"] as const)(
    "shows loading, empty, and error states for the %s tab",
    (tab: AdminReportsTab) => {
      expect(markup(createElement(ReportsLoading, { tab }))).toContain(
        "Loading",
      );
      expect(
        markup(createElement(ReportReview, { tab })),
      ).toContain(`No pending ${tab === "listings" ? "listing" : "request"} reports.`);
      expect(
        markup(createElement(ReportReview, { tab, error: "Service unavailable" })),
      ).toContain("Service unavailable");
    },
  );

  it("shows loading, empty, error, and 403 states for Messages", () => {
    expect(
      markup(createElement(ReportsLoading, { tab: "messages" })),
    ).toContain("Loading messages reports");
    expect(
      markup(createElement(ReportReview, { tab: "messages" })),
    ).toContain("No pending message reports.");
    expect(
      markup(
        createElement(ReportReview, {
          tab: "messages",
          error: "Message service unavailable",
        }),
      ),
    ).toContain("Message service unavailable");

    const unauthorized = markup(
      createElement(ReportReview, {
        tab: "messages",
        messages: [messageReport],
        unauthorized: true,
      }),
    );
    expect(unauthorized).toContain("You are not authorized to review reports.");
    expect(unauthorized).not.toContain("Inappropriate conversation");
  });

  it("shows a clear 403 state without rendering report data", () => {
    const result = markup(
      createElement(ReportReview, {
        tab: "listings",
        listings: [listing],
        unauthorized: true,
      }),
    );

    expect(result).toContain("You are not authorized to review reports.");
    expect(result).not.toContain("Unsafe listing");
    expect(result).not.toContain("Milo");
  });

});

describe("ReportReview list and detail", () => {
  it("links a listing report to its detail and omits absent listing fields", () => {
    const listMarkup = markup(
      createElement(ReportReview, { tab: "listings", listings: [listing] }),
    );
    expect(listMarkup).toContain(
      'href="/admin/reports?tab=listings&amp;report=listing-report"',
    );
    expect(listMarkup).toContain("Unsafe listing");
    expect(listMarkup).toContain("Milo");

    const detailMarkup = markup(
      createElement(ReportReview, {
        tab: "listings",
        listings: [listing],
        selectedListing: {
          ...listing,
          reported_user: reportedUser,
          special_care_notes: null,
          other_details: "Needs a quiet home",
          photo_urls: ["https://example.test/milo.jpg"],
        },
        reportedUserCounts,
      }),
    );
    expect(detailMarkup).toContain("Bruno Owner (@bruno)");
    expect(detailMarkup).toContain("Reports against this user across the platform");
    expect(detailMarkup).toContain("Total:");
    expect(detailMarkup).toContain("Pending:");
    expect(detailMarkup).toContain("Resolved:");
    expect(detailMarkup).toContain("Dismissed:");
    expect(detailMarkup).toContain("Pat Reporter (@pat)");
    expect(detailMarkup).toContain("2026-12-01T10:00:00Z");
    expect(detailMarkup).toContain("Needs a quiet home");
    expect(detailMarkup).toContain("Photos");
    expect(detailMarkup).toContain("Remove listing");
    expect(detailMarkup).not.toContain("Special care notes");
  });

  it("links a request report to its detail and shows its report content", () => {
    const listMarkup = markup(
      createElement(ReportReview, { tab: "requests", requests: [request] }),
    );
    expect(listMarkup).toContain(
      'href="/admin/reports?tab=requests&amp;report=request-report"',
    );
    expect(listMarkup).toContain("Inaccurate request");

    const detailMarkup = markup(
      createElement(ReportReview, {
        tab: "requests",
        requests: [request],
        selectedRequest: request,
      }),
    );
    expect(detailMarkup).toContain("Pat Reporter (@pat)");
    expect(detailMarkup).toContain("Applicant note");
    expect(detailMarkup).toContain("I can provide a quiet home.");
    expect(detailMarkup).toContain("Owner note");
    expect(detailMarkup).toContain("Please confirm the garden is secure.");
    expect(detailMarkup).toContain("Request status:");
    expect(detailMarkup).toContain("accepted");
    expect(detailMarkup).toContain("Remove request");
    expect(detailMarkup).toContain("Dismiss report");
  });

  it("renders the complete conversation in API order with distinct message kinds", () => {
    const listMarkup = markup(
      createElement(ReportReview, {
        tab: "messages",
        messages: [messageReport],
      }),
    );
    expect(listMarkup).toContain(
      'href="/admin/reports?tab=messages&amp;report=message-report"',
    );
    expect(listMarkup).toContain("Inappropriate conversation");
    expect(listMarkup).toContain("Milo");
    expect(listMarkup).toContain("Pat Reporter (@pat)");

    const detailMarkup = markup(
      createElement(ReportReview, {
        tab: "messages",
        messages: [messageReport],
        selectedMessage: {
          ...messageReport,
          reported_user: reportedUser,
          messages,
        },
      }),
    );
    const textPosition = detailMarkup.indexOf("First message in the conversation.");
    const photoPosition = detailMarkup.indexOf("Kind:</span> Photo");
    const documentPosition = detailMarkup.indexOf("Kind:</span> Document");
    expect(textPosition).toBeGreaterThan(-1);
    expect(photoPosition).toBeGreaterThan(textPosition);
    expect(documentPosition).toBeGreaterThan(photoPosition);
    expect(detailMarkup).toContain("Alex Sender (@alex)");
    expect(detailMarkup).toContain("Sam Sender (@sam)");
    expect(detailMarkup).toContain("2026-12-01T09:00:00Z");
    expect(detailMarkup).toContain("garden.jpg");
    expect(detailMarkup).toContain("2048 bytes");
    expect(detailMarkup).toContain("image/jpeg");
    expect(detailMarkup).toContain("proof.pdf");
    expect(detailMarkup).toContain("4096 bytes");
    expect(detailMarkup).toContain("application/pdf");
    expect(detailMarkup).toContain("Remove request");
    expect(detailMarkup).toContain("Dismiss report");
  });

  it("uses the API attachment URL inline and provides a fallback and document link", () => {
    const result = markup(
      createElement(ReportReview, {
        tab: "messages",
        messages: [messageReport],
        selectedMessage: {
          ...messageReport,
          reported_user: reportedUser,
          messages,
        },
      }),
    );

    expect(result).toContain(
      'data="/admin/reports/messages/message-report/files/photo-message"',
    );
    expect(result).toContain("Photo preview unavailable.");
    expect(result).toContain(
      'href="/admin/reports/messages/message-report/files/photo-message"',
    );
    expect(result).toContain(
      'href="/admin/reports/messages/message-report/files/document-message"',
    );
    expect(result).toContain('download="proof.pdf"');
  });

  it("shows an empty history when a reported conversation has no messages", () => {
    expect(
      markup(
        createElement(ReportReview, {
          tab: "messages",
          messages: [messageReport],
          selectedMessage: {
            ...messageReport,
            reported_user: reportedUser,
            messages: [],
          },
        }),
      ),
    ).toContain("No messages in this conversation.");
  });

  it("renders a Suspend user action across all three tabs and a status tooltip", () => {
    const listingMarkup = markup(
      createElement(ReportReview, {
        tab: "listings",
        listings: [listing],
        selectedListing: {
          ...listing,
          reported_user: reportedUser,
          special_care_notes: null,
          other_details: null,
          photo_urls: [],
        },
        reportedUserCounts,
      }),
    );
    expect(listingMarkup).toContain("Suspend user");
    expect(listingMarkup).toContain('role="tooltip"');
    expect(listingMarkup).toContain("Resolved");
    expect(listingMarkup).toContain("Dismissed");

    const requestMarkup = markup(
      createElement(ReportReview, {
        tab: "requests",
        requests: [request],
        selectedRequest: request,
        reportedUserCounts,
      }),
    );
    expect(requestMarkup).toContain("Suspend user");
    expect(requestMarkup).toContain('role="tooltip"');

    const messageMarkup = markup(
      createElement(ReportReview, {
        tab: "messages",
        messages: [messageReport],
        selectedMessage: {
          ...messageReport,
          reported_user: reportedUser,
          messages,
        },
        reportedUserCounts,
      }),
    );
    expect(messageMarkup).toContain("Suspend user");
    expect(messageMarkup).toContain('role="tooltip"');
  });
});
