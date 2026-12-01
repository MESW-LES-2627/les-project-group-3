import { describe, expect, it, vi } from "vitest";

import {
  BackendEmailSender,
  deliverEmail,
  type EmailMessage,
  type EmailSender,
  InMemoryEmailSender,
} from "@/lib/email-sender";

const SAMPLE: EmailMessage = {
  to: "bruno@example.com",
  subject: "Reset your Patas password",
  text: "Open https://patas.test/reset",
  html: '<a href="https://patas.test/reset">Reset</a>',
};

describe("InMemoryEmailSender", () => {
  it("records sent messages and clears them", async () => {
    const sender = new InMemoryEmailSender();
    await sender.send(SAMPLE);
    expect(sender.sent).toEqual([SAMPLE]);

    sender.clear();
    expect(sender.sent).toEqual([]);
  });
});

describe("BackendEmailSender", () => {
  it("posts JSON with the internal secret header to /internal/emails", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ status: "sent" }), { status: 202 }),
    );
    const sender = new BackendEmailSender({
      backendUrl: "http://backend:8000///",
      secret: "  shared-secret  ",
      fetchImpl: fetchMock,
    });

    await sender.send(SAMPLE);

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(
      "http://backend:8000/internal/emails",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-internal-email-secret": "shared-secret",
        },
        body: JSON.stringify(SAMPLE),
      },
    );
  });

  it("throws when INTERNAL_EMAIL_SECRET is not configured", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const sender = new BackendEmailSender({
      backendUrl: "http://backend:8000",
      secret: "   ",
      fetchImpl: fetchMock,
    });

    await expect(sender.send(SAMPLE)).rejects.toThrow(
      "INTERNAL_EMAIL_SECRET is not configured",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws when the backend responds with a non-OK status", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("bad gateway", { status: 502 }));
    const sender = new BackendEmailSender({
      backendUrl: "http://backend:8000",
      secret: "shared-secret",
      fetchImpl: fetchMock,
    });

    await expect(sender.send(SAMPLE)).rejects.toThrow(
      "Backend email delivery failed with status 502",
    );
  });
});

describe("deliverEmail", () => {
  it("awaits successful delivery", async () => {
    const sender = new InMemoryEmailSender();
    await deliverEmail(sender, SAMPLE);
    expect(sender.sent).toEqual([SAMPLE]);
  });

  it("reports delivery errors to the custom handler without throwing", async () => {
    const boom = new Error("backend unreachable");
    const failing: EmailSender = {
      send: () => Promise.reject(boom),
    };
    const onError = vi.fn();

    await deliverEmail(failing, SAMPLE, onError);

    expect(onError).toHaveBeenCalledWith(boom);
  });

  it("logs to console.error by default when delivery fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing: EmailSender = {
      send: () => Promise.reject(new Error("timeout")),
    };

    await deliverEmail(failing, SAMPLE);

    expect(spy).toHaveBeenCalledOnce();
    spy.mockRestore();
  });
});
