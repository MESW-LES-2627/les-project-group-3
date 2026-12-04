// Profile photo and short description rules. Checked here to give fast feedback
// before a round trip; the backend enforces the same limits (ADR 0036).

export const BIO_MAX_LENGTH = 500;
export const PROFILE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const ALLOWED_PROFILE_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type BioValidationResult =
  | { readonly ok: true; readonly bio: string | null }
  | { readonly ok: false; readonly error: string };

export function validateBio(raw: unknown): BioValidationResult {
  if (raw === null || raw === undefined) {
    return { ok: true, bio: null };
  }
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (trimmed.length === 0) {
    return { ok: true, bio: null };
  }
  if (trimmed.length > BIO_MAX_LENGTH) {
    return {
      ok: false,
      error: `Keep your description under ${BIO_MAX_LENGTH} characters.`,
    };
  }
  return { ok: true, bio: trimmed };
}

export type PhotoFileValidationResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string };

export function validateProfilePhotoFile(file: {
  readonly type: string;
  readonly size: number;
}): PhotoFileValidationResult {
  const allowed: readonly string[] = ALLOWED_PROFILE_IMAGE_TYPES;
  if (!allowed.includes(file.type)) {
    return {
      ok: false,
      error: "Please choose a JPEG, PNG, or WebP image.",
    };
  }
  if (file.size <= 0 || file.size > PROFILE_PHOTO_MAX_BYTES) {
    return {
      ok: false,
      error: "Profile photo must be 5 MB or smaller.",
    };
  }
  return { ok: true };
}

export function personInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 1).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
