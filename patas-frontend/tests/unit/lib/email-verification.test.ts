import { describe, expect, it } from "vitest";

import {
  buildConfirmationEmail,
  checkYourEmailMessage,
  CONFIRM_EMAIL_PATH,
  confirmEmailCallback,
  EMAIL_NOT_CONFIRMED,
  LINK_ALREADY_USED,
  linkProblemOf,
  resendErrorMessage,
  signInErrorMessage,
  toConfirmationLink,
  usernameInCallback,
  withLinkError,
} from "@/lib/email-verification";

const LINK =
  "http://localhost:3000/api/auth/verify-email?token=abc.def.ghi&callbackURL=";

describe("the username sent with the sign-up", () => {
  it("rides in the callback to the confirmation page and is read back from it", () => {
    const callback = confirmEmailCallback("bruno_s");
    expect(callback).toBe("/confirm-email?username=bruno_s");
    expect(usernameInCallback(callback)).toBe("bruno_s");
    expect(usernameInCallback(confirmEmailCallback("a&b=c"))).toBe("a&b=c");
  });

  it("is read only from a callback to the confirmation page on this site", () => {
    expect(usernameInCallback(CONFIRM_EMAIL_PATH)).toBeUndefined();
    expect(usernameInCallback("/animals?username=bruno_s")).toBeUndefined();
    expect(usernameInCallback("https://evil.example/confirm-email?username=x")).toBeUndefined();
    expect(usernameInCallback(undefined)).toBeUndefined();
    expect(usernameInCallback(42)).toBeUndefined();
  });
});

describe("toConfirmationLink", () => {
  function callbackOf(url: string): string | null {
    return new URL(url).searchParams.get("callbackURL");
  }

  it("sends the default callback of a blocked sign-in to the confirmation page", () => {
    const url = toConfirmationLink(`${LINK}%2F`);
    expect(callbackOf(url)).toBe(CONFIRM_EMAIL_PATH);
    expect(new URL(url).searchParams.get("token")).toBe("abc.def.ghi");
  });

  it("sends a missing, foreign or other callback to the confirmation page", () => {
    const bare = "http://localhost:3000/api/auth/verify-email?token=t";
    expect(callbackOf(toConfirmationLink(bare))).toBe(CONFIRM_EMAIL_PATH);
    for (const other of [
      "https://evil.example/confirm-email",
      "//evil.example/confirm-email",
      "/animals",
      confirmEmailCallback("bruno_s"),
    ]) {
      expect(callbackOf(toConfirmationLink(`${LINK}${encodeURIComponent(other)}`))).toBe(
        CONFIRM_EMAIL_PATH,
      );
    }
  });
});

describe("withLinkError", () => {
  it("adds the error to a path on this site and keeps its query", () => {
    expect(withLinkError("/confirm-email?from=email", LINK_ALREADY_USED)).toBe(
      "/confirm-email?from=email&error=ALREADY_USED",
    );
    expect(withLinkError("/confirm-email", "X")).toBe("/confirm-email?error=X");
  });

  it("refuses anything that would leave the site", () => {
    expect(withLinkError("https://evil.example/", "X")).toBeNull();
    expect(withLinkError("//evil.example/", "X")).toBeNull();
    expect(withLinkError("/\\evil.example/", "X")).toBeNull();
    expect(withLinkError("confirm-email", "X")).toBeNull();
  });
});

describe("linkProblemOf", () => {
  it("reads a landing without an error as a link that worked", () => {
    expect(linkProblemOf(undefined)).toBeNull();
    expect(linkProblemOf("")).toBeNull();
  });

  it("maps each refusal to a problem the page can explain", () => {
    expect(linkProblemOf("ALREADY_USED")).toBe("used");
    expect(linkProblemOf("TOKEN_EXPIRED")).toBe("expired");
    expect(linkProblemOf("INVALID_TOKEN")).toBe("invalid");
    expect(linkProblemOf("USER_NOT_FOUND")).toBe("invalid");
  });

  it("reads the first value of a repeated error", () => {
    expect(linkProblemOf(["TOKEN_EXPIRED", "ALREADY_USED"])).toBe("expired");
  });
});

describe("buildConfirmationEmail", () => {
  it("builds a text and HTML email with the link and how long it is valid", () => {
    const email = buildConfirmationEmail({
      to: "bruno@example.com",
      name: "Bruno",
      url: "https://patas.example/api/auth/verify-email?token=a&callbackURL=%2Fconfirm-email",
    });
    expect(email.to).toBe("bruno@example.com");
    expect(email.subject).toBe("Confirm your email address for Patas");
    expect(email.text).toContain("Hi Bruno,");
    expect(email.text).toContain("valid for 24 hours");
    expect(email.text).toContain(
      "https://patas.example/api/auth/verify-email?token=a&callbackURL=%2Fconfirm-email",
    );
    expect(email.html).toContain(
      'href="https://patas.example/api/auth/verify-email?token=a&amp;callbackURL=%2Fconfirm-email"',
    );
  });

  it("escapes the name and states a shorter lifetime", () => {
    const email = buildConfirmationEmail({
      to: "x@example.com",
      name: "<b>Eve</b>",
      url: "https://patas.example/x",
      expiresInSeconds: 30 * 60,
    });
    expect(email.html).toContain("Hi &lt;b&gt;Eve&lt;/b&gt;,");
    expect(email.html).not.toContain("<b>Eve</b>");
    expect(email.text).toContain("valid for 30 minutes");
  });
});

describe("messages", () => {
  it("tells how long the link in the email is valid", () => {
    expect(checkYourEmailMessage("bruno@example.com")).toBe(
      "We have sent a link to bruno@example.com. Open it within 24 hours to confirm your address and start using Patas.",
    );
  });

  it("explains an unconfirmed sign-in and passes other errors through", () => {
    expect(signInErrorMessage({ code: "EMAIL_NOT_VERIFIED", message: "Email not verified" })).toBe(
      EMAIL_NOT_CONFIRMED,
    );
    expect(signInErrorMessage({ code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" })).toBe(
      "Invalid email or password",
    );
    expect(signInErrorMessage({ message: " " })).toBe("Login failed");
  });

  it("asks to wait when too many links were asked for", () => {
    expect(resendErrorMessage({ status: 429, message: "Too many requests" })).toBe(
      "You asked for several links in a short time. Wait a minute and try again.",
    );
    expect(resendErrorMessage({ status: 400, message: "Invalid email" })).toBe("Invalid email");
    expect(resendErrorMessage({ status: 500 })).toBe("Could not send a new link. Please try again.");
  });
});
