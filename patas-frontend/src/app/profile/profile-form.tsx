"use client";

import Image from "next/image";
import {
  startTransition,
  useActionState,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";

import {
  BIO_MAX_LENGTH,
  personInitials,
  validateProfilePhotoFile,
} from "@/lib/profile";
import { USERNAME_RULE } from "@/lib/username";
import { updateProfile, type ProfileFormState } from "./actions";

type ProfileFormProps = {
  initialName: string;
  initialUsername: string;
  initialPhotoUrl: string | null;
  initialBio: string | null;
  email: string;
};

const initialState: ProfileFormState = {};

export function ProfileForm({
  initialName,
  initialUsername,
  initialPhotoUrl,
  initialBio,
  email,
}: ProfileFormProps) {
  const [state, formAction, isPending] = useActionState(
    updateProfile,
    initialState,
  );
  const [photoUrl, setPhotoUrl] = useState<string | null>(initialPhotoUrl);
  const [bio, setBio] = useState<string>(initialBio ?? "");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    const check = validateProfilePhotoFile({
      type: file.type,
      size: file.size,
    });
    if (!check.ok) {
      setUploadError(check.error);
      event.target.value = "";
      return;
    }

    setUploading(true);
    setUploadError(null);
    try {
      const presignRes = await fetch("/api/uploads/profile-photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content_type: file.type,
          size: file.size,
        }),
      });
      if (!presignRes.ok) {
        const body = (await presignRes.json().catch(() => null)) as {
          error?: unknown;
        } | null;
        throw new Error(
          typeof body?.error === "string"
            ? body.error
            : "Could not prepare photo upload.",
        );
      }

      const { upload_url, public_url } = (await presignRes.json()) as {
        upload_url: string;
        public_url: string;
      };

      const putRes = await fetch(upload_url, {
        method: "PUT",
        body: file,
        headers: { "Content-Type": file.type },
      });
      if (!putRes.ok) {
        throw new Error("Upload to storage failed. Please try again.");
      }

      setPhotoUrl(public_url);
    } catch (error) {
      setUploadError(
        error instanceof Error
          ? error.message
          : "Photo could not be uploaded. Please try again.",
      );
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  function removePhoto() {
    setPhotoUrl(null);
    setUploadError(null);
  }

  // React resets a form after running its `action`, which would put the old
  // username back over a refused one; `action` is only the pre-hydration fallback.
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploading) return;
    const form = new FormData(event.currentTarget);
    startTransition(() => formAction(form));
  }

  return (
    <form action={formAction} onSubmit={submit} className="flex flex-col gap-6">
      <input type="hidden" name="photo_url" value={photoUrl ?? ""} />

      {state.error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {state.error}
        </div>
      )}

      {state.success && (
        <div
          role="status"
          className="rounded-xl border border-leaf/30 bg-leaf/10 p-4 text-sm text-forest"
        >
          Profile updated successfully!
        </div>
      )}

      <div>
        <span className="block text-sm font-medium text-forest">
          Profile photo
        </span>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          {photoUrl ? (
            <Image
              src={photoUrl}
              alt={`${initialName} profile photo`}
              width={80}
              height={80}
              unoptimized
              className="size-20 rounded-full border border-line object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex size-20 items-center justify-center rounded-full border border-line bg-leaf-tint text-xl font-semibold text-forest"
            >
              {personInitials(initialName)}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface px-4 py-2 text-sm font-semibold text-forest transition hover:border-forest hover:bg-leaf/5">
              <span>
                {uploading
                  ? "Uploading…"
                  : photoUrl
                    ? "Change photo"
                    : "Upload photo"}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handlePhotoChange}
                disabled={uploading}
              />
            </label>
            {photoUrl && (
              <button
                type="button"
                onClick={removePhoto}
                disabled={uploading}
                className="inline-flex min-h-10 items-center justify-center rounded-xl px-3 py-2 text-sm font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-50"
              >
                Remove photo
              </button>
            )}
          </div>
        </div>
        <p className="mt-2 text-xs text-muted">
          JPEG, PNG, or WebP up to 5 MB. Remember to save changes after updating
          or removing your photo.
        </p>
        {uploadError && (
          <p role="alert" className="mt-2 text-sm font-medium text-red-700">
            {uploadError}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="email"
          className="block text-sm font-medium text-forest"
        >
          Email address
        </label>
        <input
          id="email"
          type="email"
          value={email}
          readOnly
          disabled
          className="mt-2 w-full cursor-not-allowed rounded-xl border border-line bg-surface/50 px-4 py-2.5 text-sm text-muted shadow-sm"
        />
        <p className="mt-1 text-xs text-muted">Email cannot be changed.</p>
      </div>

      <div>
        <label
          htmlFor="name"
          className="block text-sm font-medium text-forest"
        >
          Full name
        </label>
        <input
          id="name"
          name="name"
          type="text"
          defaultValue={initialName}
          required
          className="mt-2 w-full rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-forest shadow-sm focus:border-forest focus:outline-none focus:ring-1 focus:ring-forest"
        />
      </div>

      <div>
        <label
          htmlFor="username"
          className="block text-sm font-medium text-forest"
        >
          Username
        </label>
        <input
          id="username"
          name="username"
          type="text"
          defaultValue={initialUsername}
          required
          minLength={3}
          maxLength={30}
          autoComplete="username"
          aria-describedby="username-rule"
          className="mt-2 w-full rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-forest shadow-sm focus:border-forest focus:outline-none focus:ring-1 focus:ring-forest"
        />
        <p id="username-rule" className="mt-1 text-xs text-muted">
          {USERNAME_RULE} Nobody else can have it.
        </p>
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <label
            htmlFor="bio"
            className="block text-sm font-medium text-forest"
          >
            Short description
          </label>
          <span className="text-xs text-muted">
            {bio.trim().length} / {BIO_MAX_LENGTH}
          </span>
        </div>
        <textarea
          id="bio"
          name="bio"
          rows={4}
          maxLength={BIO_MAX_LENGTH}
          value={bio}
          onChange={(event) => setBio(event.target.value)}
          placeholder="Tell animal owners a little about yourself and your home."
          aria-describedby="bio-hint"
          className="mt-2 w-full rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-forest shadow-sm focus:border-forest focus:outline-none focus:ring-1 focus:ring-forest"
        />
        <p id="bio-hint" className="mt-1 text-xs text-muted">
          Optional. Shown to owners alongside your Matchmaker profile when you
          request to adopt. Leave blank to remove.
        </p>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={isPending || uploading}
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-forest px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-leaf focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:opacity-50"
        >
          {isPending ? "Saving..." : "Save changes"}
        </button>
      </div>
    </form>
  );
}
