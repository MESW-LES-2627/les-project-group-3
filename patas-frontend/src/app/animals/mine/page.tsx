import { Eye, EyeOff } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { buttonClass } from "@/components/ui/button-class";
import { AnimalPhoto } from "@/components/animal/animal-photo";
import { AdminRemovalNotice } from "@/components/animal/admin-removal-notice";
import { EmptyState } from "@/components/ui/empty-state";
import { Loading } from "@/components/ui/loading";
import { PageBand, PageBody } from "@/components/ui/page-band";
import { AnimalStatusTag } from "@/components/ui/status-tag";
import { ageLabel, speciesLabel } from "@/lib/animal-profile";
import { auth } from "@/lib/auth";
import { backendUrl } from "@/lib/backend";
import { RepublishButton } from "./republish-button";
import { UnpublishButton } from "./unpublish-button";

export const metadata: Metadata = {
  title: "My Animals | Patas",
};

type Animal = {
  id: string;
  species: string;
  name: string;
  owner_id: string;
  owner_name: string;
  owner_username: string;
  age_in_months: number | null;
  adoption_status: string;
  is_removed_by_admin: boolean;
  admin_removal_reason: string | null;
  photo_url: string | null;
};

function isAnimal(value: unknown): value is Animal {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const animal = value as Record<string, unknown>;
  return (
    typeof animal.id === "string" &&
    typeof animal.species === "string" &&
    typeof animal.name === "string" &&
    typeof animal.owner_id === "string" &&
    typeof animal.owner_name === "string" &&
    typeof animal.owner_username === "string" &&
    (animal.age_in_months === null || typeof animal.age_in_months === "number") &&
    typeof animal.adoption_status === "string" &&
    typeof animal.is_removed_by_admin === "boolean" &&
    (animal.admin_removal_reason === null ||
      typeof animal.admin_removal_reason === "string") &&
    (animal.photo_url === null || typeof animal.photo_url === "string")
  );
}

async function getMyAnimals(token: string): Promise<Animal[]> {
  const response = await fetch(`${backendUrl()}/me/animals`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Unable to load my animals: backend returned ${response.status}`);
  }

  const payload: unknown = await response.json();
  if (!Array.isArray(payload) || !payload.every(isAnimal)) {
    throw new Error("Unable to load my animals: backend returned invalid data");
  }

  return payload;
}

async function MyAnimalList({ token }: { token: string }) {
  const animals = await getMyAnimals(token);

  if (animals.length === 0) {
    return (
      <EmptyState
        title="No animals listed yet"
        species="cat"
        action={
          <Link href="/animals/new" className={buttonClass()}>
            Publish an animal
          </Link>
        }
      >
        <p>You haven&apos;t published any animals yet.</p>
      </EmptyState>
    );
  }

  return (
    <section aria-labelledby="my-animals-heading">
      <h2
        id="my-animals-heading"
        className="mb-5 font-sign text-3xl font-extrabold leading-none"
      >
        {animals.length} {animals.length === 1 ? "listing" : "listings"}
      </h2>
      <ul className="grid gap-5">
        {animals.map((animal) => (
          <MyAnimal key={animal.id} animal={animal} />
        ))}
      </ul>
    </section>
  );
}

// Whether other people can see the listing.
function visibility(animal: Animal): string {
  if (animal.is_removed_by_admin) return "Removed by administrator";
  return animal.adoption_status === "unavailable"
    ? "Not visible in catalog"
    : "Visible in catalog";
}

function MyAnimal({ animal }: { animal: Animal }) {
  const isUnpublished = animal.adoption_status === "unavailable";
  return (
    <li className="overflow-hidden rounded-2xl bg-surface shadow-card sm:grid sm:grid-cols-[14rem_minmax(0,1fr)]">
      <AnimalPhoto
        url={animal.photo_url}
        name={animal.name}
        species={animal.species}
        href={`/animals/${animal.id}`}
        className={`h-44 w-full sm:h-full ${isUnpublished ? "opacity-60" : ""}`}
      />
      <div className="flex flex-col gap-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <h3 className="min-w-0 break-words font-sign text-4xl font-extrabold leading-none">
            <Link href={`/animals/${animal.id}`} className="hover:text-cobalt">
              {animal.name}
            </Link>
          </h3>
          <AnimalStatusTag status={animal.adoption_status} />
        </div>
        <p className="text-muted">
          {speciesLabel(animal.species)},{" "}
          {animal.age_in_months === null
            ? "age not listed"
            : ageLabel(animal.age_in_months)}
        </p>
        {animal.is_removed_by_admin ? (
          <AdminRemovalNotice
            reason={animal.admin_removal_reason}
            announce={false}
          />
        ) : null}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <span className="flex items-center gap-2 font-bold">
            {isUnpublished || animal.is_removed_by_admin ? (
              <EyeOff aria-hidden="true" className="size-5 text-muted" />
            ) : (
              <Eye aria-hidden="true" className="size-5 text-ok" />
            )}
            {visibility(animal)}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/animals/${animal.id}/edit`}
              aria-label={`Edit ${animal.name}`}
              className={buttonClass("quiet", "sm")}
            >
              Edit
            </Link>
            {animal.is_removed_by_admin ? null : isUnpublished ? (
              <RepublishButton animalId={animal.id} />
            ) : (
              <UnpublishButton animalId={animal.id} animalName={animal.name} />
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

async function AuthenticatedMyAnimalList() {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) {
    redirect("/login");
  }

  const { token } = await auth.api.getToken({ headers: requestHeaders });
  return <MyAnimalList token={token} />;
}

export default function MyAnimalsPage() {
  return (
    <main className="flex flex-1 flex-col">
      <PageBand
        title="My animals"
        peek="rabbit"
        action={
          <Link href="/animals/new" className={buttonClass("accent")}>
            Publish an animal
          </Link>
        }
      >
        <p>Everything you have published, including what others cannot see.</p>
      </PageBand>
      <PageBody width="reading">
        <Suspense fallback={<Loading>Loading your animals…</Loading>}>
          <AuthenticatedMyAnimalList />
        </Suspense>
      </PageBody>
    </main>
  );
}
