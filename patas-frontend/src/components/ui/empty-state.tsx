import type { ReactNode } from "react";

import { PeekingAnimal, type PeekingSpecies } from "@/components/brand/animals";

type EmptyStateProps = {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  species?: PeekingSpecies;
};

// Nothing to show: say so, say what to do next, and let an animal keep you company.
export function EmptyState({
  title,
  children,
  action,
  species = "dog",
}: EmptyStateProps) {
  return (
    <div className="overflow-hidden rounded-2xl bg-mist px-6 pt-10 text-center">
      <h2 className="font-sign text-3xl font-extrabold leading-none text-ink">
        {title}
      </h2>
      {children ? (
        <div className="mx-auto mt-3 max-w-md text-muted">{children}</div>
      ) : null}
      {action ? (
        <div className="mt-6 flex flex-wrap justify-center gap-3">{action}</div>
      ) : null}
      <PeekingAnimal species={species} className="mx-auto mt-8 -mb-px w-40" />
    </div>
  );
}
