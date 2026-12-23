import Link from "next/link";

import { AnimalPhoto } from "@/components/animal/animal-photo";
import { NamePlate } from "@/components/ui/name-plate";
import { AnimalStatusTag } from "@/components/ui/status-tag";
import { ageLabel, districtLabel, sizeLabel, speciesLabel } from "@/lib/animal-profile";
import type { CatalogAnimal } from "@/lib/catalog-api";
import { personLabel } from "@/lib/username";

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-bold">{value}</dd>
    </div>
  );
}

// An animal in the catalog: its photo with its name plate screwed over the edge.
export function AnimalCard({ animal }: { animal: CatalogAnimal }) {
  const waiting = animal.adoption_status === "available";
  return (
    <li className="plate-host relative flex flex-col overflow-hidden rounded-2xl bg-surface shadow-card has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-petrol">
      <div className="relative">
        <AnimalPhoto
          url={animal.photo_url}
          name={animal.name}
          species={animal.species}
          className="aspect-[5/4] w-full"
        />
        {/* Waiting for a home is what the catalog is about, so only the rest is tagged. */}
        {waiting ? null : (
          <span className="absolute right-3 top-3 flex rounded-md outline-2 outline-white">
            <AnimalStatusTag status={animal.adoption_status} />
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col px-card pb-card">
        <h3 className="-mt-5 mb-3 max-w-full">
          <Link
            href={`/animals/${animal.id}`}
            className="before:absolute before:inset-0 before:z-10 focus-visible:outline-none"
          >
            <NamePlate className="text-[2.5rem]">{animal.name}</NamePlate>
          </Link>
        </h3>
        <p className="text-lg font-bold leading-tight">
          {speciesLabel(animal.species)},{" "}
          {animal.age_in_months === null
            ? "age not listed"
            : ageLabel(animal.age_in_months)}
        </p>
        <dl className="mt-2 grid gap-1 leading-6">
          {animal.size !== null ? (
            <Fact label="Size" value={sizeLabel(animal.size)} />
          ) : null}
          {animal.district !== null ? (
            <Fact label="Lives in" value={districtLabel(animal.district)} />
          ) : null}
        </dl>
        <p className="mt-auto truncate pt-3 text-sm text-muted">
          Published by {personLabel(animal.owner_name, animal.owner_username)}
        </p>
      </div>
    </li>
  );
}
