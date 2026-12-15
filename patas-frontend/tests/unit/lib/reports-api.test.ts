import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/matchmaker-api", () => ({
  bearerToken: vi.fn(async () => "test-token"),
}));

import {
  AdminReportsApiError,
  dismissAdminListingReport,
  dismissAdminMessageReport,
  dismissAdminRequestReport,
  getAdminListingReport,
  getAdminListingReports,
  getAdminMessageAttachment,
  getAdminMessageReport,
  getAdminMessageReports,
  getAdminRequestReport,
  getAdminRequestReports,
  getAdminUserReportCounts,
  getActiveReportTargets,
  getPlatformAdminStatus,
  removeAdminListing,
  removeAdminMessageRequest,
  removeAdminRequest,
  submitReport,
  suspendAdminUser,
} from "@/lib/reports-api";

const ANIMAL_ID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const fetchMock = vi.fn<typeof fetch>();
const record = {
  id: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  reporter_id: "11111111-1111-1111-1111-111111111111",
  reason: "Unsafe care",
  reported_animal_id: ANIMAL_ID,
  reported_request_id: null,
  reported_conversation_id: null,
  status: "pending",
  created_at: "2026-12-02T10:00:00Z",
};

function answer(status: number, body?: unknown) {
  fetchMock.mockResolvedValueOnce(
    body === undefined
      ? new Response(null, { status })
      : Response.json(body, { status }),
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("submitReport", () => {
  it("posts one ADR 36 target and the reason with the user's token", async () => {
    answer(201, record);

    const outcome = await submitReport(
      { type: "animal", id: ANIMAL_ID },
      "  Unsafe care  ",
    );

    expect(outcome).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/reports$/);
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(
      JSON.stringify({ reason: "Unsafe care", reported_animal_id: ANIMAL_ID }),
    );
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
  });

  describe("getActiveReportTargets", () => {
    it("loads the user's active targets without exposing report details", async () => {
      const targets = [{ type: "animal", id: ANIMAL_ID }];
      answer(200, targets);

      await expect(getActiveReportTargets()).resolves.toEqual(targets);
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toMatch(/\/me\/reports\/active$/);
      expect(new Headers(init?.headers).get("Authorization")).toBe(
        "Bearer test-token",
      );
      expect(init?.cache).toBe("no-store");
    });

    it("returns no active targets when the endpoint returns invalid or unavailable data", async () => {
      answer(200, [{ type: "person", id: ANIMAL_ID }]);
      await expect(getActiveReportTargets()).resolves.toEqual([]);

      answer(503);
      await expect(getActiveReportTargets()).resolves.toEqual([]);

      fetchMock.mockRejectedValueOnce(new Error("down"));
      await expect(getActiveReportTargets()).resolves.toEqual([]);
    });

    it("returns no active targets when the endpoint responds with invalid JSON", async () => {
      fetchMock.mockResolvedValueOnce(new Response("{", { status: 200 }));

      await expect(getActiveReportTargets()).resolves.toEqual([]);
    });
  });

  describe("admin report API", () => {
    it("uses the backend-verified platform admin flag from GET /me", async () => {
      answer(200, { is_platform_admin: true, role: "untrusted-session-role" });

      await expect(getPlatformAdminStatus("test-token")).resolves.toBe(true);
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toMatch(/\/me$/);
      expect(new Headers(init?.headers).get("Authorization")).toBe(
        "Bearer test-token",
      );
      expect(init?.cache).toBe("no-store");

      answer(200, { is_platform_admin: false });
      await expect(getPlatformAdminStatus("test-token")).resolves.toBe(false);
    });

    it("reports 403 explicitly and rejects an invalid /me payload", async () => {
      answer(403);
      await expect(getPlatformAdminStatus("test-token")).rejects.toMatchObject({
        name: "AdminReportsApiError",
        status: 403,
      });

      answer(200, { role: "platform_admin" });
      await expect(getPlatformAdminStatus("test-token")).rejects.toThrow(
        "invalid data",
      );
    });

    it("reports unavailable admin status and report API requests", async () => {
      fetchMock.mockRejectedValueOnce(new Error("down"));
      await expect(getPlatformAdminStatus("test-token")).rejects.toThrow(
        "service unavailable",
      );

      fetchMock.mockRejectedValueOnce(new Error("down"));
      await expect(getAdminListingReports("test-token")).rejects.toThrow(
        "service unavailable",
      );

      fetchMock.mockRejectedValueOnce(new Error("down"));
      await expect(
        getAdminMessageAttachment(
          "/admin/reports/messages/report-id/files/message-id",
          "test-token",
        ),
      ).rejects.toThrow("service unavailable");
    });

    it("loads listing and request reports from their distinct endpoints", async () => {
      const listing = {
        id: "listing-report",
        reason: "Unsafe listing",
        created_at: "2026-12-01T10:00:00Z",
        reporter: {
          id: "reporter-id",
          display_name: "Reporter",
          username: "reporter",
        },
        animal_id: "animal-id",
        animal_name: "Milo",
      };
      const request = {
        id: "request-report",
        reason: "Inaccurate request",
        created_at: "2026-12-01T11:00:00Z",
        reporter: {
          id: "reporter-id",
          display_name: "Reporter",
          username: "reporter",
        },
        reported_user: {
          id: "reported-id",
          display_name: "Reported",
          username: "reported",
        },
        applicant_note: "Applicant note",
        owner_note: null,
        animal_name: "Milo",
        application_status: "open",
      };

      answer(200, [listing]);
      await expect(getAdminListingReports("test-token")).resolves.toEqual([
        listing,
      ]);
      expect(String(fetchMock.mock.calls[0][0])).toMatch(
        /\/admin\/reports\/listings$/,
      );

      answer(200, [request]);
      await expect(getAdminRequestReports("test-token")).resolves.toEqual([
        request,
      ]);
      expect(String(fetchMock.mock.calls[1][0])).toMatch(
        /\/admin\/reports\/requests$/,
      );
    });

    it("rejects report responses that include a reporter email", async () => {
      answer(200, [
        {
          id: "listing-report",
          reason: "Unsafe listing",
          created_at: "2026-12-01T10:00:00Z",
          reporter: {
            id: "reporter-id",
            display_name: "Reporter",
            username: "reporter",
            email: "private@example.test",
          },
          animal_id: "animal-id",
          animal_name: "Milo",
        },
      ]);

      await expect(getAdminListingReports("test-token")).rejects.toThrow(
        "invalid data",
      );
    });

    it("loads the selected report detail from the matching category endpoint", async () => {
      const listing = {
        id: "listing-report",
        reason: "Unsafe listing",
        created_at: "2026-12-01T10:00:00Z",
        reporter: {
          id: "reporter-id",
          display_name: "Reporter",
          username: "reporter",
        },
        reported_user: {
          id: "reported-id",
          display_name: "Reported",
          username: "reported",
        },
        animal_id: "animal-id",
        animal_name: "Milo",
        special_care_notes: null,
        other_details: "Needs a quiet home",
        photo_urls: [],
      };
      const request = {
        id: "request-report",
        reason: "Inaccurate request",
        created_at: "2026-12-01T11:00:00Z",
        reporter: {
          id: "reporter-id",
          display_name: "Reporter",
          username: "reporter",
        },
        reported_user: {
          id: "reported-id",
          display_name: "Reported",
          username: "reported",
        },
        applicant_note: "Applicant note",
        owner_note: "Owner note",
        animal_name: "Milo",
        application_status: "accepted",
      };

      answer(200, listing);
      await expect(
        getAdminListingReport("listing-report", "test-token"),
      ).resolves.toEqual(listing);
      expect(String(fetchMock.mock.calls[0][0])).toMatch(
        /\/admin\/reports\/listings\/listing-report$/,
      );

      answer(200, request);
      await expect(
        getAdminRequestReport("request-report", "test-token"),
      ).resolves.toEqual(request);
      expect(String(fetchMock.mock.calls[1][0])).toMatch(
        /\/admin\/reports\/requests\/request-report$/,
      );
    });

    it("posts the admin removal justification and validates its response", async () => {
      answer(200, {
        animal_id: ANIMAL_ID,
        is_removed_by_admin: true,
        admin_removal_reason: "Repeated violations",
      });

      await expect(
        removeAdminListing(record.id, "  Repeated violations  "),
      ).resolves.toEqual({
        animal_id: ANIMAL_ID,
        is_removed_by_admin: true,
        admin_removal_reason: "Repeated violations",
      });
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toMatch(
        new RegExp(`/admin/reports/listings/${record.id}/remove$`),
      );
      expect(init?.method).toBe("POST");
      expect(init?.body).toBe(
        JSON.stringify({ reason: "Repeated violations" }),
      );
      expect(new Headers(init?.headers).get("Authorization")).toBe(
        "Bearer test-token",
      );

      answer(200, {
        animal_id: ANIMAL_ID,
        is_removed_by_admin: false,
        admin_removal_reason: "Repeated violations",
      });
      await expect(removeAdminListing(record.id, "Reason")).rejects.toThrow(
        "invalid data",
      );
    });

    it("rejects invalid removal inputs before making a request", async () => {
      await expect(removeAdminListing("not-a-uuid", "Reason")).rejects.toThrow(
        "invalid report ID",
      );
      await expect(removeAdminListing(record.id, "   ")).rejects.toThrow(
        "reason must not be blank",
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("reports unavailable and unsuccessful admin removal requests", async () => {
      fetchMock.mockRejectedValueOnce(new Error("down"));
      await expect(
        removeAdminListing(record.id, "Reason"),
      ).rejects.toThrow("service unavailable");

      answer(403);
      await expect(
        removeAdminListing(record.id, "Reason"),
      ).rejects.toMatchObject({ status: 403 });
    });

    it("keeps the backend's reason when it refuses the removal", async () => {
      answer(422, { detail: "the removal reason must not be blank" });
      await expect(
        removeAdminListing(record.id, "Reason"),
      ).rejects.toMatchObject({
        status: 422,
        detail: "the removal reason must not be blank",
      });

      answer(500);
      await expect(
        removeAdminListing(record.id, "Reason"),
      ).rejects.toMatchObject({ status: 500, detail: undefined });
    });

    it("dismisses a pending listing report with the admin's token", async () => {
      answer(204);

      await expect(dismissAdminListingReport(record.id)).resolves.toBeUndefined();
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toMatch(
        new RegExp(`/admin/reports/listings/${record.id}/dismiss$`),
      );
      expect(init?.method).toBe("POST");
      expect(new Headers(init?.headers).get("Authorization")).toBe(
        "Bearer test-token",
      );
    });

    it("reports invalid, unavailable and refused dismissals", async () => {
      await expect(dismissAdminListingReport("not-a-uuid")).rejects.toThrow(
        "invalid report ID",
      );
      expect(fetchMock).not.toHaveBeenCalled();

      fetchMock.mockRejectedValueOnce(new Error("down"));
      await expect(dismissAdminListingReport(record.id)).rejects.toThrow(
        "service unavailable",
      );

      answer(404, { detail: "Pending listing report not found" });
      await expect(dismissAdminListingReport(record.id)).rejects.toMatchObject({
        status: 404,
      });
    });

    it("rejects malformed listing photos and conversation messages", async () => {
      answer(200, {
        id: "listing-report",
        reason: "Unsafe listing",
        created_at: "2026-12-01T10:00:00Z",
        reporter: {
          id: "reporter-id",
          display_name: "Reporter",
          username: "reporter",
        },
        animal_id: "animal-id",
        animal_name: "Milo",
        special_care_notes: null,
        other_details: null,
        photo_urls: [42],
      });
      await expect(
        getAdminListingReport("listing-report", "test-token"),
      ).rejects.toThrow("invalid data");

      answer(200, {
        id: "message-report",
        reason: "Inappropriate conversation",
        created_at: "2026-12-01T12:00:00Z",
        reporter: {
          id: "reporter-id",
          display_name: "Reporter",
          username: "reporter",
        },
        animal_name: "Milo",
        messages: [{}],
      });
      await expect(
        getAdminMessageReport("message-report", "test-token"),
      ).rejects.toThrow("invalid data");
    });

    it("preserves backend 403 errors for admin report routes", async () => {
      answer(403);
      await expect(getAdminListingReports("test-token")).rejects.toBeInstanceOf(
        AdminReportsApiError,
      );
      answer(403);
      await expect(getAdminRequestReport("request-report", "test-token")).rejects
        .toMatchObject({ status: 403 });
    });

    it("loads pending message reports and conversation messages in API order", async () => {
      const report = {
        id: "message-report",
        reason: "Inappropriate conversation",
        created_at: "2026-12-01T12:00:00Z",
        reporter: {
          id: "reporter-id",
          display_name: "Reporter",
          username: "reporter",
        },
        animal_name: "Milo",
      };
      const detail = {
        ...report,
        reported_user: {
          id: "reported-id",
          display_name: "Reported",
          username: "reported",
        },
        messages: [
          {
            id: "first-message",
            kind: "text",
            body: "First",
            sender: {
              id: "sender-id",
              display_name: "Sender",
              username: "sender",
            },
            sent_at: "2026-12-01T09:00:00Z",
            file_name: null,
            file_size: null,
            content_type: null,
            attachment_url: null,
          },
          {
            id: "second-message",
            kind: "photo",
            body: null,
            sender: {
              id: "sender-id",
              display_name: "Sender",
              username: "sender",
            },
            sent_at: "2026-12-01T09:01:00Z",
            file_name: "photo.jpg",
            file_size: 100,
            content_type: "image/jpeg",
            attachment_url:
              "/admin/reports/messages/message-report/files/second-message",
          },
        ],
      };

      answer(200, [report]);
      await expect(getAdminMessageReports("test-token")).resolves.toEqual([
        report,
      ]);
      expect(String(fetchMock.mock.calls[0][0])).toMatch(
        /\/admin\/reports\/messages$/,
      );

      answer(200, detail);
      await expect(
        getAdminMessageReport("message-report", "test-token"),
      ).resolves.toEqual(detail);
      expect(String(fetchMock.mock.calls[1][0])).toMatch(
        /\/admin\/reports\/messages\/message-report$/,
      );
    });

    it("fetches attachments only at the API-provided URL and preserves failures", async () => {
      const url = "/admin/reports/messages/report-id/files/message-id";
      fetchMock.mockResolvedValueOnce(
        new Response("photo bytes", {
          status: 200,
          headers: { "Content-Type": "image/jpeg" },
        }),
      );

      const response = await getAdminMessageAttachment(url, "test-token");
      expect(await response.text()).toBe("photo bytes");
      expect(String(fetchMock.mock.calls[0][0])).toMatch(
        new RegExp(`${url}$`),
      );
      expect(
        new Headers(fetchMock.mock.calls[0][1]?.headers).get("Authorization"),
      ).toBe("Bearer test-token");

      answer(503);
      await expect(
        getAdminMessageAttachment(url, "test-token"),
      ).resolves.toMatchObject({ status: 503 });
      await expect(
        getAdminMessageAttachment("https://example.test/untrusted", "test-token"),
      ).rejects.toThrow("invalid URL");
    });
  });

  it("uses the distinct request and conversation target fields", async () => {
    answer(201, { ...record, reported_animal_id: null, reported_request_id: ANIMAL_ID });
    expect(
      await submitReport({ type: "request", id: ANIMAL_ID }, "Issue"),
    ).toEqual({ ok: true });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      reason: "Issue",
      reported_request_id: ANIMAL_ID,
    });

    answer(201, {
      ...record,
      reported_animal_id: null,
      reported_conversation_id: ANIMAL_ID,
    });
    expect(
      await submitReport({ type: "conversation", id: ANIMAL_ID }, "Issue"),
    ).toEqual({ ok: true });
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      reason: "Issue",
      reported_conversation_id: ANIMAL_ID,
    });
  });

  it("explains a duplicate and reports malformed or unavailable responses", async () => {
    answer(409);
    expect(
      await submitReport({ type: "animal", id: ANIMAL_ID }, "Issue"),
    ).toMatchObject({ problem: "already-reported" });

    answer(201, { unexpected: true });
    expect(
      await submitReport({ type: "animal", id: ANIMAL_ID }, "Issue"),
    ).toMatchObject({ problem: "unavailable" });

    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect(
      await submitReport({ type: "animal", id: ANIMAL_ID }, "Issue"),
    ).toMatchObject({ problem: "unavailable" });
  });

  it("maps missing targets, invalid reasons, and unexpected statuses", async () => {
    answer(404);
    expect(
      await submitReport({ type: "animal", id: ANIMAL_ID }, "Issue"),
    ).toMatchObject({ problem: "not-found" });

    answer(422);
    expect(
      await submitReport({ type: "animal", id: ANIMAL_ID }, "Issue"),
    ).toMatchObject({ problem: "invalid-reason" });

    answer(503);
    expect(
      await submitReport({ type: "animal", id: ANIMAL_ID }, "Issue"),
    ).toMatchObject({ problem: "unavailable" });
  });

  it("reports invalid JSON responses as unavailable", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{", { status: 201 }));

    await expect(
      submitReport({ type: "animal", id: ANIMAL_ID }, "Issue"),
    ).resolves.toMatchObject({ problem: "unavailable" });
  });

  it("does not submit invalid ids or blank reasons", async () => {
    expect(
      await submitReport({ type: "animal", id: "not-an-id" }, "Issue"),
    ).toMatchObject({ problem: "not-found" });
    expect(
      await submitReport({ type: "animal", id: ANIMAL_ID }, "   "),
    ).toMatchObject({ problem: "invalid-reason" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe("getAdminUserReportCounts", () => {
    const USER_ID = "22222222-2222-4222-8222-222222222222";

    it("loads a reported user's moderation counts across statuses", async () => {
      const counts = {
        user_id: USER_ID,
        total: 5,
        pending: 2,
        resolved: 2,
        dismissed: 1,
      };
      answer(200, counts);

      await expect(
        getAdminUserReportCounts(USER_ID, "test-token"),
      ).resolves.toEqual(counts);
      const [url, init] = fetchMock.mock.calls[0];
      expect(String(url)).toMatch(
        new RegExp(`/admin/users/${USER_ID}/report-counts$`),
      );
      expect(new Headers(init?.headers).get("Authorization")).toBe(
        "Bearer test-token",
      );
    });

    it("rejects non-admin 403 and invalid payloads", async () => {
      answer(403);
      await expect(
        getAdminUserReportCounts(USER_ID, "test-token"),
      ).rejects.toMatchObject({ status: 403 });

      answer(200, { user_id: USER_ID, total: "5" });
      await expect(
        getAdminUserReportCounts(USER_ID, "test-token"),
      ).rejects.toThrow("invalid data");
    });

    it("rejects invalid user IDs before calling the backend", async () => {
      await expect(
        getAdminUserReportCounts("not-a-uuid", "test-token"),
      ).rejects.toThrow("invalid user ID");
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});

describe("admin request and message report actions", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("dismisses request and message reports and maps 404/403 errors", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(dismissAdminRequestReport(ANIMAL_ID)).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][0]).toContain(
      `/admin/reports/requests/${ANIMAL_ID}/dismiss`,
    );

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(dismissAdminMessageReport(ANIMAL_ID)).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[1][0]).toContain(
      `/admin/reports/messages/${ANIMAL_ID}/dismiss`,
    );

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(dismissAdminRequestReport(ANIMAL_ID)).rejects.toMatchObject({
      name: "AdminReportsApiError",
      status: 404,
    });
  });

  it("removes a reported request from requests or messages tab", async () => {
    const removal = {
      application_id: record.id,
      is_removed_by_admin: true,
      admin_removal_reason: "Harassment",
      status: "closed",
    };
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(removal), { status: 200 }),
    );
    await expect(removeAdminRequest(ANIMAL_ID, " Harassment ")).resolves.toEqual(
      removal,
    );
    expect(fetchMock.mock.calls[0][0]).toContain(
      `/admin/reports/requests/${ANIMAL_ID}/remove`,
    );

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(removal), { status: 200 }),
    );
    await expect(
      removeAdminMessageRequest(ANIMAL_ID, "Harassment"),
    ).resolves.toEqual(removal);
    expect(fetchMock.mock.calls[1][0]).toContain(
      `/admin/reports/messages/${ANIMAL_ID}/remove`,
    );
  });

  it("rejects blank reasons and invalid ids before calling the backend", async () => {
    await expect(removeAdminRequest("bad-id", "Reason")).rejects.toThrow(
      "invalid report ID",
    );
    await expect(removeAdminMessageRequest(ANIMAL_ID, "   ")).rejects.toThrow(
      "must not be blank",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports unavailable, refused, and malformed request removals", async () => {
    fetchMock.mockRejectedValueOnce(new Error("down"));
    await expect(removeAdminRequest(ANIMAL_ID, "Reason")).rejects.toThrow(
      "service unavailable",
    );

    answer(422, { detail: "the removal reason must not be blank" });
    await expect(
      removeAdminMessageRequest(ANIMAL_ID, "Reason"),
    ).rejects.toMatchObject({
      name: "AdminReportsApiError",
      status: 422,
      detail: "the removal reason must not be blank",
    });

    answer(200, {
      application_id: record.id,
      is_removed_by_admin: false,
      admin_removal_reason: "Harassment",
      status: "closed",
    });
    await expect(removeAdminRequest(ANIMAL_ID, "Reason")).rejects.toThrow(
      "invalid data",
    );
  });

  it("suspends a reported user and validates errors and payload", async () => {
    const userId = "22222222-2222-4222-8222-222222222222";
    const suspension = { user_id: userId, is_suspended: true as const };

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(suspension), { status: 200 }),
    );
    await expect(suspendAdminUser(userId)).resolves.toEqual(suspension);
    expect(fetchMock.mock.calls[0][0]).toContain(`/admin/users/${userId}/suspend`);

    await expect(suspendAdminUser("not-a-uuid")).rejects.toThrow("invalid user ID");

    fetchMock.mockRejectedValueOnce(new Error("down"));
    await expect(suspendAdminUser(userId)).rejects.toThrow("service unavailable");

    answer(409, { detail: "This user is already suspended" });
    await expect(suspendAdminUser(userId)).rejects.toMatchObject({
      name: "AdminReportsApiError",
      status: 409,
      detail: "This user is already suspended",
    });

    answer(200, { user_id: userId, is_suspended: false });
    await expect(suspendAdminUser(userId)).rejects.toThrow("invalid data");
  });
});
