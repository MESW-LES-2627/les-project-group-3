import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Only the sign-in boundary and the network are replaced: how each backend answer
// becomes a message for the person is the code under test.
const token = vi.hoisted(() => vi.fn(async () => "test-token"));
vi.mock("@/lib/matchmaker-api", () => ({ bearerToken: token }));

import { getFit, getVisitorFit } from "@/lib/compatibility-api";
import type { MatchmakerAnswers } from "@/lib/matchmaker-profile";

const ID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const fit = {
  mode: "strict",
  score: 72,
  is_compatible: true,
  reasons: [{ text: "Quiet street", kind: "strength" }],
};

const fetchMock = vi.fn<typeof fetch>();

function answer(status: number, body?: unknown) {
  fetchMock.mockResolvedValueOnce(
    body === undefined
      ? new Response(null, { status })
      : Response.json(body, { status }),
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  token.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getFit", () => {
  it("asks for the chosen mode with the signed-in person's token and returns the fit", async () => {
    answer(200, fit);

    expect(await getFit(ID, "strict")).toEqual({ ok: true, fit });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(
      new RegExp(`/animals/${ID}/compatibility\\?mode=strict$`),
    );
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer test-token",
    );
  });

  it("does not call the backend for something that is not an animal id", async () => {
    expect(await getFit("nope", "loose")).toMatchObject({
      ok: false,
      problem: "not-found",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [409, undefined, "no-profile"],
    [404, undefined, "not-found"],
    [500, undefined, "unavailable"],
    // The domain refusal is text; FastAPI's type errors are a list.
    [422, { detail: "Cannot rate your own animal" }, "own-animal"],
    [422, { detail: [{ msg: "bad mode" }] }, "unavailable"],
  ])("maps the answer %i %j to %s", async (status, body, problem) => {
    answer(status, body);

    expect(await getFit(ID, "loose")).toMatchObject({ ok: false, problem });
  });

  it("does not trust a 200 whose body is not a fit", async () => {
    answer(200, { score: "high" });

    expect(await getFit(ID, "loose")).toMatchObject({
      ok: false,
      problem: "unavailable",
    });
  });

  it("reports the service as unavailable when the network fails, without throwing", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    expect(await getFit(ID, "loose")).toMatchObject({
      ok: false,
      problem: "unavailable",
    });
  });
});

describe("getVisitorFit", () => {
  const answers: MatchmakerAnswers = {
    housing: "apartment",
    time_away: "half_day",
    activity: "moderate",
    experience: "some",
    has_children: false,
    has_dogs: false,
    has_cats: false,
  };

  it("sends the visitor's answers for the chosen mode with no token and returns the fit", async () => {
    answer(200, fit);

    expect(await getVisitorFit(answers, ID, "strict")).toEqual({
      ok: true,
      fit,
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(
      new RegExp(`/animals/${ID}/compatibility/preview\\?mode=strict$`),
    );
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual(answers);
    expect(new Headers(init?.headers).get("Authorization")).toBeNull();
    expect(token).not.toHaveBeenCalled();
  });

  // FastAPI only reads a JSON body sent as JSON, and a cached fit would go stale.
  it("labels the answers as JSON and never reuses a cached fit", async () => {
    answer(200, fit);

    await getVisitorFit(answers, ID, "loose");

    const [, init] = fetchMock.mock.calls[0];
    expect(new Headers(init?.headers).get("Content-Type")).toBe(
      "application/json",
    );
    expect(init?.cache).toBe("no-store");
  });

  it("asks a visitor without answers to take the quiz, without calling the backend", async () => {
    expect(await getVisitorFit(null, ID, "loose")).toMatchObject({
      ok: false,
      problem: "no-profile",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not call the backend for something that is not an animal id", async () => {
    expect(await getVisitorFit(answers, "nope", "loose")).toMatchObject({
      ok: false,
      problem: "not-found",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [404, undefined, "not-found"],
    [500, undefined, "unavailable"],
    [422, { detail: [{ msg: "bad answer" }] }, "unavailable"],
    [200, { score: "high" }, "unavailable"],
  ])("maps the answer %i %j to %s", async (status, body, problem) => {
    answer(status, body);

    expect(await getVisitorFit(answers, ID, "loose")).toMatchObject({
      ok: false,
      problem,
    });
  });

  it("reports the service as unavailable when the network fails, without throwing", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    expect(await getVisitorFit(answers, ID, "loose")).toMatchObject({
      ok: false,
      problem: "unavailable",
    });
  });
});
