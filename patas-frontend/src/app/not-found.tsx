import type { Metadata } from "next";
import Link from "next/link";

import { buttonClass } from "@/components/ui/button-class";
import { PageBand, PageBody } from "@/components/ui/page-band";

export const metadata: Metadata = { title: "Page not found | Patas" };

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col">
      <PageBand title="Nobody lives at this address" peek="rabbit">
        <p>
          The page may have moved, or the animal you were looking for is no
          longer listed.
        </p>
      </PageBand>
      <PageBody>
        <Link href="/animals" className={buttonClass("primary", "lg")}>
          Browse animals
        </Link>
      </PageBody>
    </main>
  );
}
