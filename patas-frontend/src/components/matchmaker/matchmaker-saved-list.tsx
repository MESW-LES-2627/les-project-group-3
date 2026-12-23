"use client";

import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";

import { RequestForm } from "@/components/adoption/request-form";
import { AnimalPhoto } from "@/components/animal/animal-photo";
import { FitSummary } from "@/components/matchmaker/fit-summary";
import { buttonClass } from "@/components/ui/button-class";
import { EmptyState } from "@/components/ui/empty-state";
import { NamePlate } from "@/components/ui/name-plate";
import { Notice } from "@/components/ui/notice";
import { animalSummary } from "@/lib/animal-profile";
import type { RequestOutcome } from "@/lib/adoption";
import { personLabel } from "@/lib/username";
import type { SwipeAnimal, SwipeOutcome } from "@/lib/matchmaker-swipes";

type Props = {
  initialAnimals: SwipeAnimal[];
  remove: (animalId: string) => Promise<SwipeOutcome>;
  request: (animalId: string, note: string) => Promise<RequestOutcome>;
};

export function MatchmakerSavedList({ initialAnimals, remove, request }: Props) {
  const [animals, setAnimals] = useState(initialAnimals);
  const [requested, setRequested] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function unsave(animalId: string) {
    setError(null);
    startTransition(async () => {
      const result = await remove(animalId);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setAnimals((current) => current.filter((animal) => animal.id !== animalId));
    });
  }

  if (animals.length === 0) {
    return (
      <EmptyState
        title="No saved animals yet"
        species="cat"
        action={
          <Link href="/matchmaker?tab=swipe" className={buttonClass()}>
            Browse animals
          </Link>
        }
      >
        <p>Save an animal while swiping and it will be waiting here.</p>
      </EmptyState>
    );
  }

  return (
    <section aria-label="Saved animals" aria-busy={pending}>
      {error && (
        <Notice tone="danger" role="alert" className="mb-5">
          {error}
        </Notice>
      )}
      <ul className="grid gap-stack lg:grid-cols-2">
        {animals.map((animal) => (
          <li
            key={animal.id}
            className="plate-host flex flex-col overflow-hidden rounded-2xl bg-surface shadow-card"
          >
            <AnimalPhoto
              url={animal.photo_url}
              name={animal.name}
              species={animal.species}
              href={`/animals/${animal.id}`}
              className="h-56 w-full"
            />
            <div className="flex flex-1 flex-col px-card pb-card">
              <div className="flex items-start justify-between gap-4">
                <h2 className="relative -mt-5 min-w-0">
                  <Link
                    href={`/animals/${animal.id}`}
                    className="block rounded-xl"
                  >
                    <NamePlate className="text-5xl">{animal.name}</NamePlate>
                  </Link>
                </h2>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => unsave(animal.id)}
                  className={`mt-3 ${buttonClass("quiet", "sm")}`}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                  Remove
                </button>
              </div>
              <p className="mt-3 text-lg font-bold leading-tight">
                {animalSummary(animal)}
              </p>
              <p className="mt-1 text-sm text-muted">
                Published by{" "}
                {personLabel(animal.owner_name, animal.owner_username)}
              </p>
              {animal.fit && (
                <div className="mt-5">
                  <FitSummary fit={animal.fit} />
                </div>
              )}
              <div className="mt-6 border-t border-line pt-5">
                {animal.requested || requested.includes(animal.id) ? (
                  <Notice tone="ok" role="status">
                    Your adoption request has been sent.
                  </Notice>
                ) : (
                  <RequestForm
                    animalId={animal.id}
                    animalName={animal.name}
                    action={request}
                    onSuccess={() =>
                      setRequested((current) => [...current, animal.id])
                    }
                  />
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
