"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { validateBio } from "@/lib/profile";
import { parseUsername } from "@/lib/username";
import { updateMe } from "@/lib/username-api";

export type ProfileFormState = {
  success?: boolean;
  error?: string;
};

export async function updateProfile(
  _prevState: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const name = formData.get("name");

  if (typeof name !== "string" || !name.trim()) {
    return { error: "Name must not be blank" };
  }
  const username = parseUsername(formData.get("username"));
  if (!username.ok) {
    return { error: username.error };
  }
  const bio = validateBio(formData.get("bio"));
  if (!bio.ok) {
    return { error: bio.error };
  }

  const rawPhoto = formData.get("photo_url");
  const photoUrl =
    typeof rawPhoto === "string" && rawPhoto.trim() !== ""
      ? rawPhoto.trim()
      : null;

  const trimmedName = name.trim();
  const outcome = await updateMe({
    name: trimmedName,
    username: username.username,
    bio: bio.bio,
    photo_url: photoUrl,
  });
  if (!outcome.ok) {
    return { error: outcome.error };
  }

  try {
    await auth.api.updateUser({
      headers: await headers(),
      body: { name: trimmedName },
    });
  } catch {
    // Session sync failure is non-fatal if backend update succeeded
  }

  revalidatePath("/profile");
  revalidatePath("/animals");
  revalidatePath("/animals/mine");
  revalidatePath("/requests");

  return { success: true };
}
