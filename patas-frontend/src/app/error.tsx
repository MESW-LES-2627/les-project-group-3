"use client";

import { useEffect } from "react";

import { buttonClass } from "@/components/ui/button-class";
import { PageBand, PageBody } from "@/components/ui/page-band";

export default function ErrorPage({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex flex-1 flex-col">
      <PageBand title="This page could not be loaded" peek="dog">
        <p>Patas is not answering right now. Try again in a moment.</p>
      </PageBand>
      <PageBody>
        <button
          type="button"
          onClick={retry}
          className={buttonClass("primary", "lg")}
        >
          Try again
        </button>
      </PageBody>
    </main>
  );
}
