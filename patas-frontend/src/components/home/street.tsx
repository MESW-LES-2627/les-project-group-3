import Link from "next/link";

import { AnimalPhoto } from "@/components/animal/animal-photo";
import { NamePlate } from "@/components/ui/name-plate";
import { animalSummary } from "@/lib/animal-profile";
import type { CatalogAnimal } from "@/lib/catalog-api";

// The house fronts, in order, so neighbours never match.
const FRONTS = [
  { wall: "bg-apricot", roof: "M0 60V34L100 4l100 30v26Z", fill: "#ffb38a" },
  { wall: "bg-white", roof: "M0 60V22h22V10h36v12h84V10h36v12h22v38Z", fill: "#fff" },
  { wall: "bg-tongue", roof: "M0 60V40C36 40 50 6 100 6s64 34 100 34v20Z", fill: "#f7a3a8" },
  { wall: "bg-mist", roof: "M0 60V28h200v32Z", fill: "#dcebec" },
  { wall: "bg-apricot", roof: "M0 60V22h22V10h36v12h84V10h36v12h22v38Z", fill: "#ffb38a" },
  { wall: "bg-white", roof: "M0 60V34L100 4l100 30v26Z", fill: "#fff" },
] as const;

const STREET_LENGTH = FRONTS.length;

// A street where every window has an animal that is in the catalog right now. On a
// narrow screen you walk along it sideways.
export function Street({ animals }: { animals: readonly CatalogAnimal[] }) {
  return (
    <div className="relative">
      <ul
        aria-label="Animals waiting for a home"
        className="mx-auto flex max-w-[92rem] snap-x items-end gap-3 overflow-x-auto px-4 pt-3 [scrollbar-width:none] sm:px-6 xl:justify-center"
      >
        {animals.slice(0, STREET_LENGTH).map((animal, index) => {
          const front = FRONTS[index % FRONTS.length];
          return (
            <li
              key={animal.id}
              className="plate-host w-52 shrink-0 snap-center xl:w-auto xl:min-w-0 xl:max-w-64 xl:flex-1"
            >
              <Link
                href={`/animals/${animal.id}`}
                className="block text-center text-ink"
              >
                <svg
                  viewBox="0 0 200 60"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="-mb-px block h-14 w-full"
                >
                  <path d={front.roof} fill={front.fill} />
                </svg>
                <span
                  className={`flex flex-col items-center px-4 pt-2 ${front.wall}`}
                  // Every second house is a little taller, like a real street.
                  style={{ paddingBottom: index % 2 === 0 ? "2.25rem" : "4rem" }}
                >
                  <AnimalPhoto
                    url={animal.photo_url}
                    name={animal.name}
                    species={animal.species}
                    className="aspect-[4/5] w-full rounded-t-full border-[6px] border-white outline-2 outline-ink/15"
                  />
                  <span className="relative -mt-3 block max-w-full">
                    <NamePlate className="text-3xl">{animal.name}</NamePlate>
                  </span>
                  <span className="mt-2.5 block text-[0.9375rem] font-medium leading-tight">
                    {animalSummary(animal)}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Pavement />
    </div>
  );
}

// Calçada: the black and white wave of a Portuguese pavement.
export function Pavement() {
  return (
    <svg aria-hidden="true" className="block h-7 w-full">
      <defs>
        <pattern
          id="calcada"
          width="56"
          height="28"
          patternUnits="userSpaceOnUse"
        >
          <rect width="56" height="28" fill="#f5f8f8" />
          <path
            d="M0 9c14 0 14-9 28-9s14 9 28 9v10c-14 0-14-9-28-9S14 19 0 19Z"
            fill="#10272e"
          />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#calcada)" />
    </svg>
  );
}
