import { describe, expect, it } from "vitest";

import type { MatchmakerAnswers } from "@/lib/matchmaker-profile";
import {
  decodeVisitorAnswers,
  encodeVisitorAnswers,
  visitorCookieOptions,
} from "@/lib/visitor-answers";

// AT-35 (#141), bullet 2: a visitor's answers last while they stay on the site and
// are gone once the browser session ends. That is a cookie with no expiry date.

const answers: MatchmakerAnswers = {
  housing: "apartment",
  time_away: "half_day",
  activity: "moderate",
  experience: "some",
  has_children: false,
  has_dogs: true,
  has_cats: false,
};

describe("visitorCookieOptions", () => {
  it("makes a session cookie: no expiry, so it ends with the browser session", () => {
    const options = visitorCookieOptions("https://patas.example");

    expect(options).not.toHaveProperty("maxAge");
    expect(options).not.toHaveProperty("expires");
  });

  it("keeps the answers away from the page's scripts and other sites", () => {
    expect(visitorCookieOptions("https://patas.example")).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
  });

  it.each([
    ["https://patas.example", true],
    ["http://localhost:3000", false],
    [undefined, false],
  ])("is Secure only when the site %s is served over https", (url, secure) => {
    expect(visitorCookieOptions(url).secure).toBe(secure);
  });
});

describe("encodeVisitorAnswers", () => {
  it("keeps exactly the seven answers and drops anything else", () => {
    const withExtra = { ...answers, email: "someone@example.com" };

    expect(JSON.parse(encodeVisitorAnswers(withExtra))).toEqual(answers);
  });
});

describe("decodeVisitorAnswers", () => {
  it("reads back the answers it wrote", () => {
    expect(decodeVisitorAnswers(encodeVisitorAnswers(answers))).toEqual(
      answers,
    );
  });

  it.each([
    ["no cookie", undefined],
    ["not JSON", "not json"],
    ["an empty object", "{}"],
    ["JSON null", "null"],
    ["an unknown option", JSON.stringify({ ...answers, housing: "castle" })],
    ["a loosely typed yes/no", JSON.stringify({ ...answers, has_cats: "no" })],
  ])("treats %s as no answers", (_, raw) => {
    expect(decodeVisitorAnswers(raw)).toBeNull();
  });

  it("keeps only the seven answers when the cookie holds more", () => {
    const raw = JSON.stringify({ ...answers, role: "admin" });

    expect(decodeVisitorAnswers(raw)).toEqual(answers);
  });
});
