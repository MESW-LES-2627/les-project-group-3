import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Only Next.js's cookie jar is replaced: which cookie is read and written, with what
// value and which options, is the code under test.
const jar = vi.hoisted(() => ({
  get: vi.fn<(name: string) => { value: string } | undefined>(),
  set: vi.fn(),
  delete: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => jar) }));

import type { MatchmakerAnswers } from "@/lib/matchmaker-profile";
import {
  forgetVisitorAnswers,
  keepVisitorAnswers,
  readVisitorAnswers,
} from "@/lib/visitor-answers-api";

const answers: MatchmakerAnswers = {
  housing: "house_with_yard",
  time_away: "few_hours",
  activity: "high",
  experience: "experienced",
  has_children: true,
  has_dogs: false,
  has_cats: true,
};

beforeEach(() => {
  jar.get.mockReset();
  jar.set.mockReset();
  jar.delete.mockReset();
  vi.stubEnv("BETTER_AUTH_URL", "https://patas.example");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("readVisitorAnswers", () => {
  it("returns the answers kept in the visitor's cookie", async () => {
    jar.get.mockReturnValueOnce({ value: JSON.stringify(answers) });

    expect(await readVisitorAnswers()).toEqual(answers);
    expect(jar.get).toHaveBeenCalledWith("patas_visitor_answers");
  });

  it("returns null when the visitor has not answered", async () => {
    jar.get.mockReturnValueOnce(undefined);

    expect(await readVisitorAnswers()).toBeNull();
  });

  it("returns null for a cookie that is not seven valid answers", async () => {
    jar.get.mockReturnValueOnce({ value: '{"housing":"castle"}' });

    expect(await readVisitorAnswers()).toBeNull();
  });
});

describe("keepVisitorAnswers", () => {
  it("writes only the answers to a session cookie and returns them", async () => {
    const kept = await keepVisitorAnswers({
      ...answers,
      extra: "dropped",
    } as MatchmakerAnswers);

    expect(kept).toEqual(answers);
    const [name, value, options] = jar.set.mock.calls[0];
    expect(name).toBe("patas_visitor_answers");
    expect(JSON.parse(value)).toEqual(answers);
    expect(options).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      path: "/",
    });
  });

  it("does not mark the cookie Secure on a site served over http", async () => {
    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");

    await keepVisitorAnswers(answers);

    expect(jar.set.mock.calls[0][2]).toMatchObject({ secure: false });
  });
});

describe("forgetVisitorAnswers", () => {
  it("deletes the same cookie on the path it was set on", async () => {
    await forgetVisitorAnswers();

    expect(jar.delete).toHaveBeenCalledWith(
      expect.objectContaining({ name: "patas_visitor_answers", path: "/" }),
    );
  });
});
