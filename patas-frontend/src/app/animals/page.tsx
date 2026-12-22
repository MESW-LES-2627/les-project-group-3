import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";

import { AnimalCard } from "@/components/animal/animal-card";
import { CatalogFilterForm } from "@/components/animal/catalog-filters";
import { buttonClass } from "@/components/ui/button-class";
import { EmptyState } from "@/components/ui/empty-state";
import { Loading } from "@/components/ui/loading";
import { PageBand, PageBody } from "@/components/ui/page-band";
import { auth } from "@/lib/auth";
import { getCatalogAnimals, type CatalogAnimal } from "@/lib/catalog-api";
import {
  catalogFilters,
  catalogQuery,
  type CatalogFilters,
} from "@/lib/catalog-filters";
import { catalogPage, pager } from "@/lib/catalog-page";

export const metadata: Metadata = {
  title: "Animals | Patas",
};

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function Catalog({ searchParams }: Props) {
  const params = await searchParams;
  const filters = catalogFilters(params);
  const page = catalogPage(params);
  const { animals, total } = await getCatalogAnimals(filters, page);
  return (
    <>
      <CatalogFilterForm filters={filters} />
      <AnimalList
        animals={animals}
        total={total}
        filtered={Object.keys(filters).length > 0}
      />
      <Pager filters={filters} page={page} total={total} />
    </>
  );
}

// Previous and next keep the filters; applying filters starts again at page 1.
function Pager({
  filters,
  page,
  total,
}: {
  filters: CatalogFilters;
  page: number;
  total: number;
}) {
  const links = pager(page, total);
  if (links === null) {
    return null;
  }
  return (
    <nav
      aria-label="Catalog pages"
      className="mt-10 flex items-center justify-between gap-4"
    >
      {links.previous !== null ? (
        <Link
          href={`/animals${catalogQuery(filters, links.previous)}`}
          className={PAGE_LINK}
        >
          Previous
        </Link>
      ) : (
        <span />
      )}
      {links.label !== null ? (
        <p className="text-muted">{links.label}</p>
      ) : null}
      {links.next !== null ? (
        <Link
          href={`/animals${catalogQuery(filters, links.next)}`}
          className={PAGE_LINK}
        >
          Next
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

const PAGE_LINK = buttonClass("secondary");

function AnimalList({
  animals,
  total,
  filtered,
}: {
  animals: CatalogAnimal[];
  total: number;
  filtered: boolean;
}) {
  if (animals.length === 0 && total > 0) {
    return (
      <EmptyState
        title="There are no animals on this page"
        action={
          <Link href="/animals" className={buttonClass()}>
            Go to the first page
          </Link>
        }
      />
    );
  }

  if (animals.length === 0 && filtered) {
    return (
      <EmptyState
        title="No animals match these filters"
        species="cat"
        action={
          <Link href="/animals" className={buttonClass()}>
            See every animal
          </Link>
        }
      >
        <p>Try fewer filters, or look at everyone.</p>
      </EmptyState>
    );
  }

  if (animals.length === 0) {
    return (
      <EmptyState title="No animals listed yet">
        <p>Check back soon to meet the next animals looking for a home.</p>
      </EmptyState>
    );
  }

  return (
    <section aria-labelledby="available-animals-heading">
      <h2
        id="available-animals-heading"
        className="mb-5 font-sign text-3xl font-extrabold leading-none"
      >
        {total} {total === 1 ? "animal" : "animals"}
      </h2>
      <ul className="grid gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
        {animals.map((animal) => (
          <AnimalCard key={animal.id} animal={animal} />
        ))}
      </ul>
    </section>
  );
}

// Visitors see the catalog too (AC5); only a logged-in user gets the button.
async function PublishLink() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return (
      <p>
        <Link href="/login" className="link">
          Log in
        </Link>{" "}
        to publish an animal.
      </p>
    );
  }
  return (
    <Link href="/animals/new" className={buttonClass("accent")}>
      Publish an animal
    </Link>
  );
}

export default function AnimalsPage({ searchParams }: Props) {
  return (
    <main className="flex flex-1 flex-col">
      <PageBand
        title="Who is waiting for a home?"
        peek="dog"
        action={
          <Suspense fallback={null}>
            <PublishLink />
          </Suspense>
        }
      >
        <p>Open a profile to see how each animal lives and what it needs.</p>
      </PageBand>
      <PageBody>
        <Suspense fallback={<Loading>Loading animals…</Loading>}>
          <Catalog searchParams={searchParams} />
        </Suspense>
      </PageBody>
    </main>
  );
}
