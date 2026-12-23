import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { auth } from "@/lib/auth";

import { AnimalForm } from "@/components/animal/animal-form";
import { Loading } from "@/components/ui/loading";
import { PageBand, PageBody } from "@/components/ui/page-band";

import { publishAnimalAction } from "./actions";

export const metadata: Metadata = {
  title: "Publish an animal | Patas",
};

async function RequireSession({ children }: { children: React.ReactNode }) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/login");
  }
  return children;
}

export default function NewAnimalPage() {
  return (
    <main className="flex flex-1 flex-col">
      <PageBand title="Tell us about the animal" peek="rabbit">
        <p>
          Its needs and personality help people find a good fit. Only the name
          and species are required.
        </p>
      </PageBand>
      <PageBody>
        <Suspense fallback={<Loading>Loading the form…</Loading>}>
          <RequireSession>
            <AnimalForm
              action={publishAnimalAction}
              submitLabel="Publish animal"
              pendingLabel="Publishing…"
            />
          </RequireSession>
        </Suspense>
      </PageBody>
    </main>
  );
}
