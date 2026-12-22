import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { PeekingAnimal } from "@/components/brand/animals";
import { HandoverDemo } from "@/components/home/handover-demo";
import { Pavement, Street } from "@/components/home/street";
import { buttonClass } from "@/components/ui/button-class";
import { getCatalogAnimals } from "@/lib/catalog-api";

export const metadata: Metadata = {
  title: "Patas | Every animal needs an address",
};

const STEPS = [
  {
    title: "Find who fits",
    text: "Read how each animal lives. Answer the Matchmaker questions and see what suits your home and what might not.",
  },
  {
    title: "Ask to adopt",
    text: "Write to the owner about you and your home. You can follow the request at any time.",
  },
  {
    title: "Talk it through",
    text: "Once the owner accepts, you share a private conversation and a checklist for the day.",
  },
  {
    title: "Bring them home",
    text: "You both confirm the handover on Patas. Only then is the adoption complete.",
  },
];

// The animals in the windows are the catalog's own. If it cannot be reached the
// street is empty and the rest of the page still works.
async function LiveStreet() {
  await connection();
  let animals: Awaited<ReturnType<typeof getCatalogAnimals>>["animals"] = [];
  try {
    ({ animals } = await getCatalogAnimals({}, 1));
  } catch (error) {
    console.error("Unable to load the animals of the home page", error);
  }
  const waiting = animals.filter(
    (animal) => animal.adoption_status === "available",
  );
  return waiting.length > 0 ? <Street animals={waiting} /> : <EmptyStreet />;
}

function EmptyStreet() {
  return (
    <div>
      <div className="flex justify-center gap-6 px-4">
        <PeekingAnimal species="rabbit" className="-mb-px w-40 sm:w-64" />
        <PeekingAnimal species="dog" className="-mb-px w-40 sm:w-64" />
      </div>
      <Pavement />
    </div>
  );
}

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col">
      <section className="enamel overflow-hidden">
        <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-8 sm:px-6 sm:pb-10 sm:pt-12">
          <h1 className="max-w-4xl font-sign text-[clamp(3.75rem,11vw,7.5rem)] font-extrabold leading-[0.86] tracking-[-0.01em]">
            Every animal needs an address.
          </h1>
          <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <p className="max-w-xl text-lg leading-7 text-white/90 sm:text-xl sm:leading-8">
              Patas brings together animals that need a home and people whose
              home fits them, from the first message to the handover.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/animals" className={buttonClass("accent", "lg")}>
                Meet the animals
              </Link>
              <Link href="/matchmaker" className={buttonClass("onEnamel", "lg")}>
                See who fits my home
              </Link>
            </div>
          </div>
        </div>
        <Suspense fallback={<div className="h-[27rem]" aria-hidden="true" />}>
          <LiveStreet />
        </Suspense>
      </section>

      <section
        aria-labelledby="how-heading"
        className="mx-auto grid w-full max-w-6xl gap-12 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-center lg:gap-16"
      >
        <div>
          <h2
            id="how-heading"
            className="font-sign text-5xl font-extrabold leading-[0.95] sm:text-6xl"
          >
            It takes two to hang a plate straight
          </h2>
          <ol className="mt-8 grid gap-6">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-5">
                <span
                  aria-hidden="true"
                  className="w-7 shrink-0 font-sign text-5xl font-extrabold leading-[0.85] text-cobalt"
                >
                  {index + 1}
                </span>
                <div>
                  <h3 className="text-xl font-bold leading-tight">
                    {step.title}
                  </h3>
                  <p className="mt-1 max-w-md text-muted">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <HandoverDemo />
      </section>

      <section
        aria-labelledby="matchmaker-heading"
        className="overflow-hidden bg-collar"
      >
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pt-14 sm:flex-row sm:items-end sm:justify-between sm:px-6 sm:pt-16">
          <div className="max-w-xl sm:pb-16">
            <h2
              id="matchmaker-heading"
              className="font-sign text-5xl font-extrabold leading-[0.95] sm:text-6xl"
            >
              A garden, two kids and a grumpy cat?
            </h2>
            <p className="mt-4 text-lg leading-7">
              Tell the Matchmaker about your home and it says how well each
              animal fits, and why. You can try it without an account.
            </p>
            <Link href="/matchmaker" className={`mt-6 ${buttonClass("primary", "lg")}`}>
              Answer the questions
            </Link>
          </div>
          <PeekingAnimal
            species="cat"
            className="-mb-px w-64 shrink-0 self-center sm:w-80 sm:self-end"
          />
        </div>
      </section>

      <section
        aria-labelledby="rehome-heading"
        className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-16 sm:px-6 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="max-w-2xl">
          <h2
            id="rehome-heading"
            className="font-sign text-4xl font-extrabold leading-none sm:text-5xl"
          >
            Looking for a home for an animal?
          </h2>
          <p className="mt-3 text-lg text-muted">
            Publish its profile, read who is asking, and choose the person
            yourself.
          </p>
        </div>
        <Link href="/animals/new" className={buttonClass("secondary", "lg")}>
          Publish an animal
        </Link>
      </section>
    </main>
  );
}
