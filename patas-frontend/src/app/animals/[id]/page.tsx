import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AdoptionSection } from "@/components/adoption/adoption-section";
import { AdminRemovalNotice } from "@/components/animal/admin-removal-notice";
import { PhotoGallery } from "@/components/animal/photo-gallery";
import { FitSection } from "@/components/compatibility/fit-section";
import { ReportButton } from "@/components/report-button";
import { BackLink } from "@/components/ui/back-link";
import { Loading } from "@/components/ui/loading";
import { NamePlate } from "@/components/ui/name-plate";
import { Notice } from "@/components/ui/notice";
import { AnimalStatusTag } from "@/components/ui/status-tag";
import { submitReportAction } from "@/app/reports/actions";
import { ageLabel, animalSummary, districtLabel } from "@/lib/animal-profile";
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
  value: string | null;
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

function DetailGroup({ title, items }: { title: string; items: DetailItem[] }) {
  return (
    <section aria-label={title}>
      <h2 className="font-sign text-3xl font-extrabold leading-none">{title}</h2>
      <dl className="mt-3 grid gap-x-10 sm:grid-cols-2">
        {items.map(({ label, value }) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-4 border-b border-line py-2.5"
          >
            <dt className="text-muted">{label}</dt>
            <dd
              className={
                value === null ? "whitespace-nowrap text-right text-muted" : "text-right font-bold"
              }
            >
              {value === null ? "Not provided" : formatValue(value)}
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
      <h2 className="font-sign text-3xl font-extrabold leading-none">{title}</h2>
      <p className="mt-2 max-w-prose whitespace-pre-wrap text-muted">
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
    <>
      {animal.is_removed_by_admin ? (
        <div className="mb-6">
          <AdminRemovalNotice reason={animal.admin_removal_reason} />
        </div>
      ) : animal.adoption_status === "unavailable" ? (
        <Notice className="mb-6">
          Only you can see this page: {animal.name} is not visible in the
          catalog. Republish it from{" "}
          <Link href="/animals/mine" className="link">
            My animals
          </Link>{" "}
          to show it again.
        </Notice>
      ) : null}

      <div className="grid gap-stack lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-x-12">
        <PhotoGallery
          name={animal.name}
          species={animal.species}
          urls={animal.photo_urls}
        />

        {/* On a wide screen the name and the request stay beside the whole profile. */}
        <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="lg:sticky lg:top-6">
            <h1>
              <NamePlate className="text-[clamp(3.75rem,8vw,5.5rem)] motion-safe:animate-hang">
                {animal.name}
              </NamePlate>
            </h1>
            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2">
              <AnimalStatusTag status={animal.adoption_status} />
              {animal.is_removed_by_admin ? (
                <span className="rounded-md bg-danger-soft px-2.5 py-1 text-sm font-bold leading-tight text-danger">
                  Removed by administrator
                </span>
              ) : null}
              <p className="text-lg font-bold leading-tight">{animalSummary(animal)}</p>
            </div>
            <p className="mt-2 text-muted">
              Published by {personLabel(animal.owner_name, animal.owner_username)}
            </p>

            {/* On a phone the request comes first; the fit is worth a look before it. */}
            {session?.user.id !== animal.owner_id ? (
              <a href="#fit" className="link mt-5 inline-block lg:hidden">
                See how well {animal.name} fits your home first
              </a>
            ) : null}

            <AdoptionSection
              animalId={animal.id}
              animalName={animal.name}
              ownerId={animal.owner_id}
              animalStatus={animal.adoption_status}
            />

            {session && session.user.id !== animal.owner_id ? (
              <div className="mt-6">
                <ReportButton
                  target={reportTarget}
                  action={submitReportAction}
                  initiallySubmitted={hasActiveReport}
                />
              </div>
            ) : null}
          </div>
        </div>

        <div className="grid content-start gap-section lg:col-start-1 lg:row-start-2">
          <div id="fit" className="scroll-mt-6 empty:hidden">
            <FitSection
              animalId={animal.id}
              animalName={animal.name}
              ownerId={animal.owner_id}
            />
          </div>
          <DetailGroup
            title="About"
            items={[
              {
                label: "Age",
                value:
                  animal.age_in_months === null
                    ? null
                    : ageLabel(animal.age_in_months),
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
          <TextDetail title="Special care" value={animal.special_care_notes} />
          <TextDetail title="Other details" value={animal.other_details} />
        </div>
      </div>
    </>
  );
}

export default function AnimalDetailPage({ params }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-stack px-4 py-8 sm:px-6">
      <BackLink href="/animals">Back to animals</BackLink>
      <Suspense fallback={<Loading>Loading animal profile…</Loading>}>
        <AnimalDetail params={params} />
      </Suspense>
    </main>
  );
}
