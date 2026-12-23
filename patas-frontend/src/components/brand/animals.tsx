import type { ReactNode } from "react";

// Patas' own animals: flat shapes in the palette, always looking over an edge, so
// every drawing sits on the bottom of whatever holds it.

export type PeekingSpecies = "dog" | "cat" | "rabbit";

const INK = "#10272e";
const TONGUE = "#f7a3a8";
const COLLAR = "#ffb38a";

function Paw({ x, fill, toe }: { x: number; fill: string; toe: string }) {
  return (
    <g transform={`translate(${x} 122)`}>
      <path d="M0 40V17C0 6 8 0 19 0s19 6 19 17v23Z" fill={fill} />
      <path
        d="M13 14v11M25 14v11"
        stroke={toe}
        strokeWidth="3"
        strokeLinecap="round"
      />
    </g>
  );
}

function Dog() {
  const shade = "#dd8252";
  return (
    <>
      <path
        d="M100 20c-37 0-56 25-56 62 0 44 20 78 56 78s56-34 56-78c0-37-19-62-56-62Z"
        fill={COLLAR}
      />
      <path
        d="M100 20c-7 16-10 34-9 58 1 14 5 22 9 22s8-8 9-22c1-24-2-42-9-58Z"
        fill="#fff"
      />
      <path
        d="M62 30C38 24 20 42 16 70c-3 22 4 42 17 42 15 0 19-17 21-37 1-17 4-31 8-45Z"
        fill={shade}
      />
      <path
        d="M138 30c22-9 41 3 47 30 5 21 1 40-12 42-14 2-21-13-25-32-3-16-6-28-10-40Z"
        fill={shade}
      />
      <ellipse cx="100" cy="112" rx="34" ry="27" fill="#fff" />
      <path d="M90 122h20v14a10 10 0 0 1-20 0Z" fill={TONGUE} />
      <path
        d="M80 118c6 7 15 7 20 0 5 7 14 7 20 0"
        fill="none"
        stroke={INK}
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M90 92h20c6 0 8 6 4 10l-9 9a7 7 0 0 1-10 0l-9-9c-4-4-2-10 4-10Z"
        fill={INK}
      />
      <circle cx="74" cy="76" r="7.5" fill={INK} />
      <circle cx="126" cy="76" r="7.5" fill={INK} />
      <circle cx="76.5" cy="73" r="2.4" fill="#fff" />
      <circle cx="128.5" cy="73" r="2.4" fill="#fff" />
      <Paw x={18} fill={COLLAR} toe={shade} />
      <Paw x={144} fill={COLLAR} toe={shade} />
    </>
  );
}

function Cat() {
  return (
    <>
      <path
        d="M42 88 38 28c0-7 7-10 12-6l30 23c13-4 27-4 40 0l30-23c5-4 12-1 12 6l-4 60c2 42-20 72-58 72S40 130 42 88Z"
        fill={INK}
      />
      <path d="m51 41 2 27 17-14ZM149 41l-2 27-17-14Z" fill={TONGUE} />
      <path
        d="M100 42v22M86 45l3 15M114 45l-3 15"
        stroke="#3d606b"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path d="M58 90c8-12 24-12 30 2-9 9-22 9-30-2ZM142 90c-8-12-24-12-30 2 9 9 22 9 30-2Z" fill={COLLAR} />
      <ellipse cx="74" cy="90" rx="3.6" ry="8" fill={INK} />
      <ellipse cx="126" cy="90" rx="3.6" ry="8" fill={INK} />
      <path d="M94 104h12c3 0 4 3 2 5l-6 6c-1 1-3 1-4 0l-6-6c-2-2-1-5 2-5Z" fill={TONGUE} />
      <path
        d="M84 118c5 6 12 6 16 0 4 6 11 6 16 0"
        fill="none"
        stroke="#fff"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M34 102l24 4M32 118l25-1M166 102l-24 4M168 118l-25-1"
        stroke="#fff"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <Paw x={20} fill={INK} toe="#3d606b" />
      <Paw x={142} fill={INK} toe="#3d606b" />
    </>
  );
}

function Rabbit() {
  return (
    <>
      <path
        d="M80 74C62 58 54 26 62 8c4-9 14-8 19 1 9 16 13 40 11 62ZM118 72c-2-24 6-46 22-60 8-7 17-4 17 6 0 21-11 46-28 60Z"
        fill="#fff"
      />
      <path
        d="M81 62C71 48 66 30 69 19c6 3 13 24 14 42ZM126 62c1-18 9-32 19-40 1 13-6 30-17 42Z"
        fill={TONGUE}
      />
      <path
        d="M101 58c-33 0-52 21-52 51 0 32 21 51 52 51s52-19 52-51c0-30-19-51-52-51Z"
        fill="#fff"
      />
      <circle cx="78" cy="101" r="7" fill={INK} />
      <circle cx="124" cy="101" r="7" fill={INK} />
      <circle cx="80.5" cy="98" r="2.2" fill="#fff" />
      <circle cx="126.5" cy="98" r="2.2" fill="#fff" />
      <circle cx="66" cy="118" r="8" fill="#ffd3db" />
      <circle cx="136" cy="118" r="8" fill="#ffd3db" />
      <path d="M95 112h12c3 0 4 3 2 5l-6 5c-1 1-3 1-4 0l-6-5c-2-2-1-5 2-5Z" fill={TONGUE} />
      <path
        d="M90 128c4 4 8 4 11-1 3 5 7 5 11 1"
        fill="none"
        stroke={INK}
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <Paw x={24} fill="#fff" toe="#cddcde" />
      <Paw x={140} fill="#fff" toe="#cddcde" />
    </>
  );
}

const DRAWINGS: Record<PeekingSpecies, () => ReactNode> = {
  dog: Dog,
  cat: Cat,
  rabbit: Rabbit,
};

export function PeekingAnimal({
  species,
  className,
}: {
  species: PeekingSpecies;
  className?: string;
}) {
  const Drawing = DRAWINGS[species];
  return (
    <svg viewBox="0 0 200 150" aria-hidden="true" className={className}>
      <Drawing />
    </svg>
  );
}

// The drawing and ground that stand in for a missing photo. A species we have no
// drawing for gets the rabbit; an unknown one gets none.
const STAND_INS = new Map<string, { species: PeekingSpecies; ground: string }>([
  ["dog", { species: "dog", ground: "bg-petrol" }],
  ["cat", { species: "cat", ground: "bg-tongue" }],
  ["other", { species: "rabbit", ground: "bg-apricot" }],
]);

export function standInFor(species: string | undefined) {
  return species === undefined ? undefined : STAND_INS.get(species);
}
