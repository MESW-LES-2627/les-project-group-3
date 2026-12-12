import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/reports-api", () => ({
  AdminReportsApiError: class AdminReportsApiError extends Error {
    constructor(
      readonly status: number,
      action: string,
    ) {
      super(`Unable to ${action}: backend returned ${status}`);
    }
  },
  getAdminListingReport: vi.fn(),
  getAdminListingReports: vi.fn(),
  getAdminMessageReport: vi.fn(),
  getAdminMessageReports: vi.fn(),
  getAdminRequestReport: vi.fn(),
  getAdminRequestReports: vi.fn(),
  getAdminUserReportCounts: vi.fn(),
  getPlatformAdminStatus: vi.fn(),
}));

import {
  getAdminMessageReport,
  getAdminMessageReports,
  getAdminListingReport,
  getAdminListingReports,
  getAdminRequestReport,
  getAdminRequestReports,
  getAdminUserReportCounts,
  getPlatformAdminStatus,
  AdminReportsApiError,
} from "@/lib/reports-api";
import { loadAdminReports } from "@/lib/admin-reports";

describe("loadAdminReports", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getPlatformAdminStatus).mockResolvedValue(true);
    vi.mocked(getAdminListingReports).mockResolvedValue([]);
    vi.mocked(getAdminListingReport).mockRejectedValue(
      new Error("Unable to load listing report: backend returned 404"),
    );
  });

  it("ignores a selected listing report that is no longer pending", async () => {
    await expect(
      loadAdminReports("listings", "removed-report-id", "test-token"),
    ).resolves.toMatchObject({
      kind: "listings",
      reports: [],
      selectedReport: undefined,
    });

    expect(getAdminListingReport).not.toHaveBeenCalled();
  });

  it("loads the selected report from each tab's pending report list", async () => {
    const reporter = {
      id: "reporter-id",
      display_name: "Reporter",
      username: "reporter",
    };
    const reportedUser = {
      id: "reported-id",
      display_name: "Reported",
      username: "reported",
    };
    const counts = {
      user_id: "reported-id",
      total: 4,
      pending: 2,
      resolved: 1,
      dismissed: 1,
    };
    const listing = {
      id: "listing-id",
      reason: "Unsafe listing",
      created_at: "2026-12-01T10:00:00Z",
      reporter,
      animal_id: "animal-id",
      animal_name: "Milo",
    };
    const listingDetail = {
      ...listing,
      reported_user: reportedUser,
      special_care_notes: null,
      other_details: null,
      photo_urls: [],
    };
    const request = {
      id: "request-id",
      reason: "Inaccurate request",
      created_at: "2026-12-01T11:00:00Z",
      reporter,
      reported_user: reportedUser,
      applicant_note: null,
      owner_note: null,
      animal_name: "Milo",
      application_status: "open",
    };
    const message = {
      id: "message-id",
      reason: "Inappropriate conversation",
      created_at: "2026-12-01T12:00:00Z",
      reporter,
      animal_name: "Milo",
    };
    const messageDetail = {
      ...message,
      reported_user: reportedUser,
      messages: [],
    };

    vi.mocked(getAdminListingReports).mockResolvedValue([listing]);
    vi.mocked(getAdminListingReport).mockResolvedValue(listingDetail);
    vi.mocked(getAdminRequestReports).mockResolvedValue([request]);
    vi.mocked(getAdminRequestReport).mockResolvedValue(request);
    vi.mocked(getAdminMessageReports).mockResolvedValue([message]);
    vi.mocked(getAdminMessageReport).mockResolvedValue(messageDetail);
    vi.mocked(getAdminUserReportCounts).mockResolvedValue(counts);

    await expect(
      loadAdminReports("listings", listing.id, "test-token"),
    ).resolves.toMatchObject({
      kind: "listings",
      reports: [listing],
      selectedReport: listingDetail,
      reportedUserCounts: counts,
    });
    await expect(
      loadAdminReports("requests", request.id, "test-token"),
    ).resolves.toMatchObject({
      kind: "requests",
      reports: [request],
      selectedReport: request,
      reportedUserCounts: counts,
    });
    await expect(
      loadAdminReports("messages", message.id, "test-token"),
    ).resolves.toMatchObject({
      kind: "messages",
      reports: [message],
      selectedReport: messageDetail,
      reportedUserCounts: counts,
    });
  });

  it("returns unauthorized without loading reports for a non-admin", async () => {
    vi.mocked(getPlatformAdminStatus).mockResolvedValue(false);

    await expect(
      loadAdminReports("listings", undefined, "test-token"),
    ).resolves.toEqual({ kind: "unauthorized" });
    expect(getAdminListingReports).not.toHaveBeenCalled();
  });

  it("maps forbidden responses to unauthorized and surfaces other failures", async () => {
    vi.mocked(getAdminListingReports).mockRejectedValue(
      new AdminReportsApiError(403, "load listing reports"),
    );
    await expect(
      loadAdminReports("listings", undefined, "test-token"),
    ).resolves.toEqual({ kind: "unauthorized" });

    vi.mocked(getAdminListingReports).mockRejectedValue(
      new Error("backend unavailable"),
    );
    await expect(
      loadAdminReports("listings", undefined, "test-token"),
    ).resolves.toEqual({ kind: "error", message: "backend unavailable" });

    vi.mocked(getAdminListingReports).mockRejectedValue("unexpected failure");
    await expect(
      loadAdminReports("listings", undefined, "test-token"),
    ).resolves.toEqual({
      kind: "error",
      message: "Unable to load reports. Please try again.",
    });
  });
});
