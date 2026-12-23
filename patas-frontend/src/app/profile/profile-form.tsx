"use client";

import {
  startTransition,
  useActionState,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";

import { buttonClass } from "@/components/ui/button-class";
import { Notice } from "@/components/ui/notice";
import { PersonPhoto } from "@/components/ui/person-photo";
import {
  BIO_MAX_LENGTH,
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
    <form action={formAction} onSubmit={submit} className="flex max-w-2xl flex-col gap-stack">
      <input type="hidden" name="photo_url" value={photoUrl ?? ""} />

      {state.error && (
        <Notice tone="danger" role="alert">
          {state.error}
        </Notice>
      )}

      {state.success && (
        <Notice tone="ok" role="status">
          Profile updated successfully!
        </Notice>
      )}

      <div>
        <span className="block text-lg font-bold leading-tight">
          Profile photo
        </span>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <PersonPhoto
            url={photoUrl}
            name={initialName}
            className="size-28 text-4xl"
          />

          <div className="flex flex-wrap items-center gap-3">
            <label
              className={`cursor-pointer has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-petrol ${buttonClass("secondary", "sm")}`}>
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
                className="sr-only"
                onChange={handlePhotoChange}
                disabled={uploading}
              />
            </label>
            {photoUrl && (
              <button
                type="button"
                onClick={removePhoto}
                disabled={uploading}
                className={buttonClass("quietDanger", "sm")}
              >
                Remove photo
              </button>
            )}
          </div>
        </div>
        <p className="mt-2 text-[0.9375rem] leading-snug text-muted">
          JPEG, PNG, or WebP up to 5 MB. Remember to save changes after updating
          or removing your photo.
        </p>
        {uploadError && (
          <p role="alert" className="mt-2 font-bold text-danger">
            {uploadError}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="email"
          className="block text-lg font-bold leading-tight"
        >
          Email address
        </label>
        <input
          id="email"
          type="email"
          value={email}
          readOnly
          disabled
          className="field mt-2"
        />
        <p className="mt-1 text-[0.9375rem] leading-snug text-muted">Email cannot be changed.</p>
      </div>

      <div>
        <label
          htmlFor="name"
          className="block text-lg font-bold leading-tight"
        >
          Full name
        </label>
        <input
          id="name"
          name="name"
          type="text"
          defaultValue={initialName}
          required
          className="field mt-2"
        />
      </div>

      <div>
        <label
          htmlFor="username"
          className="block text-lg font-bold leading-tight"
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
          className="field mt-2"
        />
        <p id="username-rule" className="mt-1 text-[0.9375rem] leading-snug text-muted">
          {USERNAME_RULE} Nobody else can have it.
        </p>
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <label
            htmlFor="bio"
            className="block text-lg font-bold leading-tight"
          >
            Short description
          </label>
          <span className="text-[0.9375rem] leading-snug text-muted">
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
          className="field mt-2"
        />
        <p id="bio-hint" className="mt-1 text-[0.9375rem] leading-snug text-muted">
          Optional. Shown to owners alongside your Matchmaker profile when you
          request to adopt. Leave blank to remove.
        </p>
      </div>

      <div className="border-t border-line pt-6">
        <button
          type="submit"
          disabled={isPending || uploading}
          className={buttonClass()}
        >
          {isPending ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}
