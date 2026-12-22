"use client";

import { useId, useState, useTransition } from "react";

import { buttonClass } from "@/components/ui/button-class";
import { FieldError } from "@/components/matchmaker/field-error";
import { republishAnimalAction } from "./actions";

// No confirmation: republishing is harmless and can be undone by unpublishing.
export function RepublishButton({ animalId }: { animalId: string }) {
  const id = useId();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const handleRepublish = () => {
    setError(null);
    startTransition(async () => {
      const result = await republishAnimalAction(animalId);
      if (result?.error) {
        setError(result.error);
      }
    });
  };

  return (
    <div>
      <button
        type="button"
        onClick={handleRepublish}
        disabled={isPending}
        aria-describedby={error ? `${id}-error` : undefined}
        className={buttonClass("secondary", "sm")}
      >
        {isPending ? "Republishing…" : "Republish"}
      </button>
      {error ? (
        <div role="alert">
          <FieldError id={`${id}-error`}>{error}</FieldError>
        </div>
      ) : null}
    </div>
  );
}
