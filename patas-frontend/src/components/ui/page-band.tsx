import type { ReactNode } from "react";

import { PeekingAnimal, type PeekingSpecies } from "@/components/brand/animals";

type PageBandProps = {
  title: ReactNode;
  children?: ReactNode;
  // The page's main action, beside the title.
  action?: ReactNode;
  peek?: PeekingSpecies;
};

// The petrol band that opens a page: it continues the header, and an animal looks
// over its lower edge.
export function PageBand({ title, children, action, peek }: PageBandProps) {
  return (
    <div className="enamel relative overflow-hidden">
      <div className="mx-auto flex w-full max-w-6xl gap-8 px-4 pt-8 sm:px-6 sm:pt-12">
        <div className="min-w-0 flex-1 pb-8 sm:pb-12">
          <h1 className="font-sign text-5xl font-extrabold leading-[0.95] sm:text-7xl">
            {title}
          </h1>
          {children ? (
            <div className="mt-3 max-w-xl text-lg leading-7 text-white/90">
              {children}
            </div>
          ) : null}
          {action ? <div className="mt-6">{action}</div> : null}
        </div>
        {peek ? (
          <PeekingAnimal
            species={peek}
            className="-mb-px hidden w-52 shrink-0 self-end sm:block lg:w-64"
          />
        ) : null}
      </div>
    </div>
  );
}

// The column under the band. As wide as the band's own, so content starts under the title.
export function PageBody({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-section">
      {children}
    </div>
  );
}
