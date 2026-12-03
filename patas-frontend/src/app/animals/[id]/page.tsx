import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AdoptionSection } from "@/components/adoption/adoption-section";
import { AdminRemovalNotice } from "@/components/animal/admin-removal-notice";
import { FitSection } from "@/components/compatibility/fit-section";
import { ReportButton } from "@/components/report-button";
import { submitReportAction } from "@/app/reports/actions";
import { animalStatusLabel } from "@/lib/adoption-status";
import { districtLabel } from "@/lib/animal-profile";
import { auth } from "@/lib/auth";
import { backendUrl } from "@/lib/backend";
import { getActiveReportTargets } from "@/lib/reports-api";
import { isTargetActivelyReported } from "@/lib/reporting";
import { personLabel } from "@/lib/username";

type Props = {
  params: Promise<{ id: string }>;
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
  sex: string | null;
  is_neutered: string | null;
  district: string | null;
  size: string | null;
  activity_level: string | null;
  space_requirement: string | null;
  shedding: string | null;
  grooming_needs: string | null;
  behaves_well_with_children: string | null;
  behaves_well_with_dogs: string | null;
  behaves_well_with_cats: string | null;
  behaves_well_with_other_animals: string | null;
  training_needs: string | null;
  tolerance_for_time_alone: string | null;
  noise_level: string | null;
  suitable_for_first_time_owners: string | null;
  special_care_notes: string | null;
  other_details: string | null;
  photo_urls: string[];
};

type DetailItem = {
  label: string;
  value: string | number | null;
};

async function getAnimal(id: string): Promise<Animal | null> {
  const response = await fetch(`${backendUrl()}/animals/${id}`, {
    cache: "no-store",
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Unable to load animal: backend returned ${response.status}`);
  }

  return (await response.json()) as Animal;
}

// An unpublished animal is hidden from everyone but its owner, who still opens
// it from My animals or a request (ADR 0032).
async function getOwnAnimal(id: string): Promise<Animal | null> {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) {
    return null;
  }
  const { token } = await auth.api.getToken({ headers: requestHeaders });
  const response = await fetch(
    `${backendUrl()}/me/animals/${encodeURIComponent(id)}`,
    { cache: "no-store", headers: { Authorization: `Bearer ${token}` } },
  );

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Unable to load animal: backend returned ${response.status}`);
  }

  return (await response.json()) as Animal;
}

async function findAnimal(id: string): Promise<Animal | null> {
  return (await getAnimal(id)) ?? (await getOwnAnimal(id));
}

function formatValue(value: string): string {
  return value.replaceAll("_", " ").replace(/^\w/, (letter) => letter.toUpperCase());
}

function DetailGroup({
  title,
  items,
}: {
  title: string;
  items: DetailItem[];
}) {
  return (
    <section className="border-t border-line pt-5" aria-label={title}>
      <h2 className="text-lg font-semibold text-forest">{title}</h2>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
        {items.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-xs font-medium text-muted">{label}</dt>
            <dd
              className={
                value === null
                  ? "mt-1 text-sm text-muted"
                  : "mt-1 text-sm font-semibold text-forest"
              }
            >
              {value === null
                ? "Not provided"
                : typeof value === "number"
                  ? `${value} months`
                  : formatValue(value)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function TextDetail({ title, value }: { title: string; value: string | null }) {
  return (
    <section>
      <h2 className="text-sm font-semibold text-forest">{title}</h2>
      <p className="mt-1 whitespace-pre-wrap text-sm text-muted">
        {value ?? "Not provided"}
      </p>
    </section>
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  try {
    const animal = await findAnimal(id);
    return {
      title: animal ? `${animal.name} | Patas` : "Animal Not Found | Patas",
    };
  } catch {
    return {
      title: "Animal Profile | Patas",
    };
  }
}

async function AnimalDetail({ params }: Props) {
  const { id } = await params;
  const animal = await findAnimal(id);

  if (!animal) {
    notFound();
  }
  const session = await auth.api.getSession({ headers: await headers() });
  const reportTarget = { type: "animal" as const, id: animal.id };
  const hasActiveReport =
    session !== null && session.user.id !== animal.owner_id
      ? isTargetActivelyReported(await getActiveReportTargets(), reportTarget)
      : false;

  return (
    <section className="rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8">
      {animal.is_removed_by_admin ? (
        <AdminRemovalNotice reason={animal.admin_removal_reason} />
      ) : animal.adoption_status === "unavailable" ? (
        <p className="mb-6 rounded-xl bg-muted/10 px-4 py-3 text-sm text-muted">
          Only you can see this page: {animal.name} is not visible in the
          catalog. Republish it from{" "}
          <Link href="/animals/mine" className="font-semibold text-forest underline">
            My animals
          </Link>{" "}
          to show it again.
        </p>
      ) : null}
      {animal.photo_urls.length > 0 && (
        <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {animal.photo_urls.map((url, index) => (
            <Image
              key={url}
              src={url}
              alt={`${animal.name} photo ${index + 1}`}
              width={600}
              height={600}
              unoptimized
              className="aspect-square w-full rounded-xl border border-line object-cover"
            />
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-full bg-leaf/10 px-3 py-1 text-xs font-semibold capitalize text-leaf">
          {formatValue(animal.species)}
        </span>
        <span className="rounded-full bg-sunlight/20 px-3 py-1 text-xs font-medium text-forest">
          {animalStatusLabel(animal.adoption_status)}
        </span>
      </div>

      <h1 className="mt-4 text-3xl font-bold text-forest sm:text-4xl">
        {animal.name}
      </h1>
      {animal.is_removed_by_admin ? (
        <span className="mt-3 inline-flex rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-800">
          Removed by administrator
        </span>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          Published by {personLabel(animal.owner_name, animal.owner_username)}
        </p>
        {session && session.user.id !== animal.owner_id ? (
          <ReportButton
            target={reportTarget}
            action={submitReportAction}
            initiallySubmitted={hasActiveReport}
          />
        ) : null}
      </div>

      <div className="mt-6 space-y-6">
        <DetailGroup
          title="About"
          items={[
            {
              label: "Age",
              value: animal.age_in_months,
            },
            { label: "Sex", value: animal.sex },
            { label: "Neutered status", value: animal.is_neutered },
            { label: "Size", value: animal.size },
            {
              label: "District",
              value: animal.district && districtLabel(animal.district),
            },
          ]}
        />
        <DetailGroup
          title="Daily care"
          items={[
            { label: "Activity level", value: animal.activity_level },
            { label: "Space requirement", value: animal.space_requirement },
            { label: "Shedding", value: animal.shedding },
            { label: "Grooming needs", value: animal.grooming_needs },
            { label: "Training needs", value: animal.training_needs },
            {
              label: "Tolerance for time alone",
              value: animal.tolerance_for_time_alone,
            },
            { label: "Noise level", value: animal.noise_level },
          ]}
        />
        <DetailGroup
          title="Compatibility"
          items={[
            {
              label: "With children",
              value: animal.behaves_well_with_children,
            },
            { label: "With dogs", value: animal.behaves_well_with_dogs },
            { label: "With cats", value: animal.behaves_well_with_cats },
            {
              label: "With other animals",
              value: animal.behaves_well_with_other_animals,
            },
            {
              label: "Suitable for first-time owners",
              value: animal.suitable_for_first_time_owners,
            },
          ]}
        />
        <section className="space-y-4 border-t border-line pt-5">
          <TextDetail title="Special care" value={animal.special_care_notes} />
          <TextDetail title="Other details" value={animal.other_details} />
        </section>
      </div>

      <FitSection
        animalId={animal.id}
        animalName={animal.name}
        ownerId={animal.owner_id}
      />

      <AdoptionSection
        animalId={animal.id}
        animalName={animal.name}
        ownerId={animal.owner_id}
        animalStatus={animal.adoption_status}
      />
    </section>
  );
}

export default function AnimalDetailPage({ params }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6 sm:py-14">
      <Link
        href="/animals"
        className="inline-flex items-center text-sm font-medium text-muted transition hover:text-forest"
      >
        ← Back to animals
      </Link>

      <Suspense fallback={<p>Loading animal profile...</p>}>
        <AnimalDetail params={params} />
      </Suspense>
    </main>
  );
}
