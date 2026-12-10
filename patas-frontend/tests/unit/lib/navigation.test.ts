import { describe, expect, it } from "vitest";

import { MY_LINKS, PUBLIC_LINKS, currentLink } from "@/lib/navigation";

const ALL = [...PUBLIC_LINKS, ...MY_LINKS];

function current(pathname: string): string | null {
  return currentLink(pathname, ALL)?.label ?? null;
}

describe("currentLink", () => {
  it("lights the link of the page I am on", () => {
    expect(current("/animals")).toBe("Browse animals");
    expect(current("/matchmaker")).toBe("Matchmaker");
    expect(current("/requests")).toBe("Requests");
    expect(current("/conversations")).toBe("Messages");
    expect(current("/profile")).toBe("Profile");
  });

  it("lights the most specific link, so my animals are not browsing", () => {
    expect(current("/animals/mine")).toBe("My animals");
    expect(current("/animals/3f2b8c1e")).toBe("Browse animals");
  });

  it("counts a conversation as Messages, not Requests", () => {
    expect(current("/requests/3f2b8c1e")).toBe("Messages");
  });

  it("does not match a path that only starts with the same letters", () => {
    expect(current("/requestsx")).toBeNull();
    expect(current("/profiles")).toBeNull();
  });

  it("lights nothing on a page outside the header", () => {
    expect(current("/login")).toBeNull();
    expect(current("/")).toBeNull();
  });

  it("only looks at the links it is given", () => {
    expect(currentLink("/conversations", PUBLIC_LINKS)).toBeNull();
  });
});
