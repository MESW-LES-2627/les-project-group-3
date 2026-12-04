import { describe, expect, it } from "vitest";

import {
  BIO_MAX_LENGTH,
  PROFILE_PHOTO_MAX_BYTES,
  personInitials,
  validateBio,
  validateProfilePhotoFile,
} from "@/lib/profile";

describe("validateBio", () => {
  it("normalizes null, undefined, and blank text to null", () => {
    expect(validateBio(null)).toEqual({ ok: true, bio: null });
    expect(validateBio(undefined)).toEqual({ ok: true, bio: null });
    expect(validateBio("   \n  ")).toEqual({ ok: true, bio: null });
    expect(validateBio(123)).toEqual({ ok: true, bio: null });
  });

  it("trims surrounding whitespace and accepts up to the maximum length", () => {
    expect(validateBio("  Calm home  ")).toEqual({
      ok: true,
      bio: "Calm home",
    });
    expect(validateBio("a".repeat(BIO_MAX_LENGTH))).toEqual({
      ok: true,
      bio: "a".repeat(BIO_MAX_LENGTH),
    });
  });

  it("rejects descriptions over the maximum length", () => {
    expect(validateBio("a".repeat(BIO_MAX_LENGTH + 1))).toEqual({
      ok: false,
      error: `Keep your description under ${BIO_MAX_LENGTH} characters.`,
    });
  });
});

describe("validateProfilePhotoFile", () => {
  it.each(["image/jpeg", "image/png", "image/webp"])(
    "accepts %s within the 5 MB size limit",
    (type) => {
      expect(validateProfilePhotoFile({ type, size: 1024 })).toEqual({
        ok: true,
      });
      expect(
        validateProfilePhotoFile({ type, size: PROFILE_PHOTO_MAX_BYTES }),
      ).toEqual({ ok: true });
    },
  );

  it.each(["application/pdf", "text/plain", "image/gif", ""])(
    "rejects non-allowed MIME type %j",
    (type) => {
      expect(validateProfilePhotoFile({ type, size: 1024 })).toEqual({
        ok: false,
        error: "Please choose a JPEG, PNG, or WebP image.",
      });
    },
  );

  it("rejects empty files and files larger than 5 MB", () => {
    expect(
      validateProfilePhotoFile({ type: "image/jpeg", size: 0 }),
    ).toEqual({
      ok: false,
      error: "Profile photo must be 5 MB or smaller.",
    });
    expect(
      validateProfilePhotoFile({
        type: "image/png",
        size: PROFILE_PHOTO_MAX_BYTES + 1,
      }),
    ).toEqual({
      ok: false,
      error: "Profile photo must be 5 MB or smaller.",
    });
  });
});

describe("personInitials", () => {
  it("builds initials from first and last name, single name, or blank", () => {
    expect(personInitials("Bruno Silva")).toBe("BS");
    expect(personInitials("Ana Maria Costa")).toBe("AC");
    expect(personInitials("Bruno")).toBe("B");
    expect(personInitials("   ")).toBe("?");
  });
});
