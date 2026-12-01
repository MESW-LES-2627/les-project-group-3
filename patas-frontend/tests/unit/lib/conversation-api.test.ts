import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Only the sign-in boundary and the network are replaced: how each backend answer
// becomes something the conversation can show is the code under test.
vi.mock("@/lib/matchmaker-api", () => ({
  bearerToken: vi.fn(async () => "test-token"),
}));

import { getFile, getMessages, postFile, postMessage } from "@/lib/conversation-api";

const ID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const AFTER = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const fetchMock = vi.fn<typeof fetch>();

const message = {
  id: AFTER,
  application_id: ID,
  sender_id: "11111111-1111-1111-1111-111111111111",
  sender_name: "Bruno",
  sender_username: "bruno",
  kind: "text",
  body: "Can I visit Rex?",
  file: null,
  sent_at: "2026-11-26T10:00:00Z",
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

describe("getMessages", () => {
  it("reads the conversation with the signed-in person's token", async () => {
    answer(200, [message]);

    const result = await getMessages(ID);

    expect(result).toEqual({ kind: "ok", messages: [message] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(new RegExp(`/applications/${ID}/messages$`));
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
  });

  it("asks only for the messages after the last one it has", async () => {
    answer(200, []);

    await getMessages(ID, AFTER);

    expect(String(fetchMock.mock.calls[0][0])).toMatch(
      new RegExp(`/applications/${ID}/messages\\?after=${AFTER}$`),
    );
  });

  it("ignores an after that is not a message id", async () => {
    answer(200, []);

    await getMessages(ID, "../../oops");

    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/messages$/);
  });

  it("says there is no conversation when the backend answers 404", async () => {
    answer(404);

    expect(await getMessages(ID)).toEqual({ kind: "not-found" });
  });

  it("does not call the backend for something that is not a request id", async () => {
    expect(await getMessages("not-a-uuid")).toEqual({ kind: "not-found" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is unavailable when the backend fails or answers something unexpected", async () => {
    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect(await getMessages(ID)).toEqual({ kind: "unavailable" });

    answer(500);
    expect(await getMessages(ID)).toEqual({ kind: "unavailable" });

    answer(200, [{ ...message, body: 3 }]);
    expect(await getMessages(ID)).toEqual({ kind: "unavailable" });
  });
});

describe("postMessage", () => {
  it("posts the text and returns the saved message", async () => {
    answer(201, message);

    const outcome = await postMessage(ID, "Can I visit Rex?");

    expect(outcome).toEqual({ ok: true, message });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(new RegExp(`/applications/${ID}/messages$`));
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(JSON.stringify({ body: "Can I visit Rex?" }));
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
  });

  it("explains each refusal from the backend", async () => {
    answer(404);
    expect(await postMessage(ID, "Hi")).toMatchObject({
      ok: false,
      problem: "not-found",
    });

    answer(409, { detail: { code: "conversation_closed" } });
    expect(await postMessage(ID, "Hi")).toMatchObject({
      ok: false,
      problem: "closed",
      message: "This request has ended. Messages can no longer be sent.",
    });

    answer(422);
    expect(await postMessage(ID, "   ")).toMatchObject({
      ok: false,
      problem: "blank",
    });

    answer(422);
    expect(await postMessage(ID, "a".repeat(2001))).toMatchObject({
      ok: false,
      problem: "too-long",
    });
  });

  it("is unavailable when the backend cannot be reached or fails", async () => {
    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect(await postMessage(ID, "Hi")).toMatchObject({ problem: "unavailable" });

    answer(500);
    expect(await postMessage(ID, "Hi")).toMatchObject({ problem: "unavailable" });

    answer(201, { unexpected: true });
    expect(await postMessage(ID, "Hi")).toMatchObject({ problem: "unavailable" });
  });

  it("does not call the backend for something that is not a request id", async () => {
    expect(await postMessage("not-a-uuid", "Hi")).toMatchObject({
      problem: "not-found",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// US-22: files go to the backend as raw bytes, with their name in the address.

const photo = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], {
  type: "image/jpeg",
});
const shared = {
  ...message,
  kind: "photo",
  body: null,
  file: { name: "garden.jpg", size: 3, content_type: "image/jpeg", available: true },
};

describe("postFile", () => {
  it("sends the bytes with the name and returns the saved message", async () => {
    answer(201, shared);

    const outcome = await postFile(ID, photo, "Cartão de vacinação.jpg");

    expect(outcome).toEqual({ ok: true, message: shared });
    const [url, init] = fetchMock.mock.calls[0];
    // The name stays out of the address, which access logs keep.
    expect(String(url)).toMatch(new RegExp(`/applications/${ID}/files$`));
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(photo);
    const headers = new Headers(init?.headers);
    expect(headers.get("X-File-Name")).toBe(
      "Cart%C3%A3o%20de%20vacina%C3%A7%C3%A3o.jpg",
    );
    expect(headers.get("Content-Type")).toBe("application/octet-stream");
    expect(headers.get("Authorization")).toBe("Bearer test-token");
  });

  it("does not send a file the backend would refuse", async () => {
    const svg = new Blob(["<svg/>"], { type: "image/svg+xml" });
    expect(await postFile(ID, svg, "x.svg")).toMatchObject({ problem: "file-type" });

    const big = new Blob([new Uint8Array(4 * 1024 * 1024 + 1)], {
      type: "application/pdf",
    });
    expect(await postFile(ID, big, "scan.pdf")).toMatchObject({
      problem: "file-too-big",
      message: "A file can have at most 4 MB.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("explains each refusal from the backend", async () => {
    answer(404);
    expect(await postFile(ID, photo, "a.jpg")).toMatchObject({ problem: "not-found" });

    answer(409, { detail: { code: "conversation_closed" } });
    expect(await postFile(ID, photo, "a.jpg")).toMatchObject({ problem: "closed" });

    // A file that looked fine here but the backend could not read as a photo.
    answer(422);
    expect(await postFile(ID, photo, "a.jpg")).toMatchObject({ problem: "file-type" });

    answer(503);
    expect(await postFile(ID, photo, "a.jpg")).toMatchObject({
      problem: "unavailable",
    });

    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect(await postFile(ID, photo, "a.jpg")).toMatchObject({
      problem: "unavailable",
    });
  });

  it("does not call the backend for something that is not a request id", async () => {
    expect(await postFile("nope", photo, "a.jpg")).toMatchObject({
      problem: "not-found",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("getFile", () => {
  it("fetches the file of one message with the signed-in person's token", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("pdf-bytes", {
        status: 200,
        headers: { "Content-Type": "application/pdf" },
      }),
    );

    const response = await getFile(ID, AFTER);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("pdf-bytes");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(new RegExp(`/applications/${ID}/files/${AFTER}$`));
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
  });

  it("passes on that a file is gone or not there", async () => {
    answer(410, { detail: { code: "files_closed" } });
    expect((await getFile(ID, AFTER)).status).toBe(410);

    answer(404);
    expect((await getFile(ID, AFTER)).status).toBe(404);
  });

  it("is 503 when the backend cannot be reached", async () => {
    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect((await getFile(ID, AFTER)).status).toBe(503);
  });

  it("does not call the backend for ids that are not ids", async () => {
    expect((await getFile("../x", AFTER)).status).toBe(404);
    expect((await getFile(ID, "../x")).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
