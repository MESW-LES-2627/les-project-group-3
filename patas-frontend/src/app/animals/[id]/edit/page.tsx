import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { isAnimalId, type AnimalDescription } from "@/lib/animal-form";
import { auth } from "@/lib/auth";
import { backendUrl } from "@/lib/backend";

import { AdminRemovalNotice } from "@/components/animal/admin-removal-notice";
import { AnimalForm } from "@/components/animal/animal-form";
import { BackLink } from "@/components/ui/back-link";
import { Loading } from "@/components/ui/loading";

import { editAnimalAction } from "./actions";

export const metadata: Metadata = {
  title: "Edit animal | Patas",
};

type Props = {
  params: Promise<{ id: string }>;
};

type OwnedAnimal = AnimalDescription & {
  adoption_status: string;
  is_removed_by_admin: boolean;
  admin_removal_reason: string | null;
};

// Not GET /animals/{id}: that one hides unpublished animals.
async function getMyAnimal(
  id: string,
  token: string,
): Promise<OwnedAnimal | null> {
  const response = await fetch(
    `${backendUrl()}/me/animals/${encodeURIComponent(id)}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    },
  );
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(
      `Unable to load the animal: backend returned ${response.status}`,
    );
  }
  return (await response.json()) as OwnedAnimal;
}

async function EditAnimal({ params }: Props) {
  const { id } = await params;
  if (!isAnimalId(id)) {
    notFound();
  }
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) {
    redirect("/login");
  }
  const { token } = await auth.api.getToken({ headers: requestHeaders });
  const animal = await getMyAnimal(id, token);
  if (!animal) {
    notFound();
  }

  return (
    <>
      {animal.is_removed_by_admin ? (
        <AdminRemovalNotice reason={animal.admin_removal_reason} />
      ) : null}
      <header className="mb-section max-w-2xl">
        <h1 className="font-sign text-5xl font-extrabold leading-[0.95] sm:text-6xl">
          Edit {animal.name}
        </h1>
        <p className="mt-3 text-lg leading-7 text-muted">
          Name and species are required. Details left empty are removed when
          you save.
          {animal.adoption_status === "unavailable" &&
            " This animal stays unpublished."}
        </p>
      </header>
      <AnimalForm
        action={editAnimalAction.bind(null, id)}
        initial={animal}
        submitLabel="Save changes"
        pendingLabel="Saving…"
      />
    </>
  );
}

export default function EditAnimalPage({ params }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-stack px-4 py-8 sm:px-6">
      <BackLink href="/animals/mine">Back to my animals</BackLink>
      <Suspense fallback={<Loading>Loading the animal…</Loading>}>
        <EditAnimal params={params} />
      </Suspense>
    </main>
  );
}
