import type { ReactNode } from "react";

import { PeekingAnimal, type PeekingSpecies } from "@/components/brand/animals";

const GROUNDS: Record<PeekingSpecies, string> = {
  dog: "bg-petrol",
  cat: "bg-tongue",
  rabbit: "bg-apricot",
};

// Every page about getting in: the form on one side, on the other an animal looking
// out of a window.
export function AuthPage({
  title,
  species,
  children,
}: {
  title: string;
  species: PeekingSpecies;
  children: ReactNode;
}) {
  return (
    <main className="grid flex-1 lg:grid-cols-2">
      <div className="flex flex-col justify-center px-4 py-12 sm:px-6 sm:py-16">
        <div className="mx-auto flex w-full max-w-md flex-col gap-6">
          <h1 className="font-sign text-5xl font-extrabold leading-[0.95] sm:text-6xl">
            {title}
          </h1>
          {children}
        </div>
      </div>
      <div
        aria-hidden="true"
        className="hidden items-end justify-center bg-mist px-12 pt-16 lg:flex"
      >
        <div
          className={`flex aspect-[3/4] max-h-[36rem] w-full max-w-md items-end justify-center overflow-hidden rounded-t-full border-[14px] border-b-0 border-white ${GROUNDS[species]}`}
        >
          <PeekingAnimal species={species} className="-mb-px w-[96%]" />
        </div>
      </div>
    </main>
  );
}
