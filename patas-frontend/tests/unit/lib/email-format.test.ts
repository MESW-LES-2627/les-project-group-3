import { describe, expect, it } from "vitest";

import { escapeHtml, formatExpiry, greetingFor } from "@/lib/email-format";

describe("formatExpiry", () => {
  it("says whole hours in hours", () => {
    expect(formatExpiry(60 * 60)).toBe("1 hour");
    expect(formatExpiry(24 * 60 * 60)).toBe("24 hours");
  });

  it("says anything else in minutes, at least one", () => {
    expect(formatExpiry(90 * 60)).toBe("90 minutes");
    expect(formatExpiry(60)).toBe("1 minute");
    expect(formatExpiry(1)).toBe("1 minute");
  });
});

describe("escapeHtml", () => {
  it("escapes the characters that would break out of text or an attribute", () => {
    expect(escapeHtml(`<a href="x">&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;",
    );
  });
});

describe("greetingFor", () => {
  it("greets by name, or without one when it is blank", () => {
    expect(greetingFor("  Bruno ")).toBe("Hi Bruno,");
    expect(greetingFor("   ")).toBe("Hi,");
  });
});
