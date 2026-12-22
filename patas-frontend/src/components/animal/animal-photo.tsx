import Image from "next/image";
import Link from "next/link";

import { PeekingAnimal, standInFor } from "@/components/brand/animals";
import { LogoMark } from "@/components/brand/logo";

type Props = {
  // The animal's first photo (photo_url from the backend), or null.
  url: string | null;
  name: string;
  // Chooses the drawing that stands in for a missing photo, where it is known.
  species?: string;
  // Size and shape of the box; the photo or the drawing fills it.
  className: string;
  // Where clicking the photo leads; without it the photo is not a link.
  href?: string;
};

function StandIn({ species }: { species?: string }) {
  const drawing = standInFor(species);
  if (!drawing) {
    return (
      <span className="grid size-full place-items-center bg-cobalt p-[18%]">
        <LogoMark className="max-h-24 w-full max-w-24" />
      </span>
    );
  }
  return (
    <span
      className={`flex size-full items-end justify-center overflow-hidden ${drawing.ground}`}
    >
      <PeekingAnimal
        species={drawing.species}
        className="-mb-px max-h-[92%] w-[94%] max-w-80"
      />
    </span>
  );
}

// The animal's photo, or a drawing everywhere it has none (ADR 0032, ADR 0053).
export function AnimalPhoto({ url, name, species, className, href }: Props) {
  const picture = url ? (
    <Image
      src={url}
      alt={href ? "" : name}
      width={600}
      height={400}
      unoptimized
      draggable={false}
      className="size-full object-cover"
    />
  ) : (
    <span
      role={href ? undefined : "img"}
      aria-label={href ? undefined : `No photo of ${name} yet`}
      className="block size-full"
    >
      <StandIn species={species} />
    </span>
  );

  if (!href) {
    return <div className={`overflow-hidden ${className}`}>{picture}</div>;
  }
  // The focus ring is drawn inside the link: some cards clip what sticks out.
  return (
    <Link
      href={href}
      aria-label={`Open ${name}'s profile`}
      draggable={false}
      className={`block overflow-hidden focus-visible:-outline-offset-4 ${className}`}
    >
      {picture}
    </Link>
  );
}
