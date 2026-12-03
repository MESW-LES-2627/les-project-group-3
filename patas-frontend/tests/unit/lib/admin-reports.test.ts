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
  getPlatformAdminStatus: vi.fn(),
}));

import {
  getAdminListingReport,
  getAdminListingReports,
  getPlatformAdminStatus,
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
});
