import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { Loading } from "@/components/ui/loading";
import { PageBand, PageBody } from "@/components/ui/page-band";
import { auth } from "@/lib/auth";
import { backendUrl } from "@/lib/backend";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = {
  title: "Profile | Patas",
};

type UserProfile = {
  id: string;
  name: string;
  email: string;
  username: string;
  is_platform_admin: boolean;
  photo_url: string | null;
  bio: string | null;
};

async function getProfile(token: string): Promise<UserProfile> {
  const response = await fetch(`${backendUrl()}/me`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Unable to load profile: backend returned ${response.status}`);
  }

  return (await response.json()) as UserProfile;
}

async function ProfileContent() {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });

  if (!session) {
    redirect("/login");
  }

  const { token } = await auth.api.getToken({ headers: requestHeaders });
  const profile = await getProfile(token);

  return (
    <ProfileForm
      initialName={profile.name}
      initialUsername={profile.username}
      initialPhotoUrl={profile.photo_url}
      initialBio={profile.bio}
      email={profile.email}
    />
  );
}

export default function ProfilePage() {
  return (
    <main className="flex flex-1 flex-col">
      <PageBand title="Your profile" peek="dog">
        <p>
          Your name, username, photo and description help owners get to know you
          when you ask to adopt.
        </p>
      </PageBand>
      <PageBody width="reading">
        <Suspense fallback={<Loading>Loading your profile…</Loading>}>
          <ProfileContent />
        </Suspense>
      </PageBody>
    </main>
  );
}
