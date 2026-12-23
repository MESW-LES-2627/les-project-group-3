"use client";

import Image from "next/image";
import { useState } from "react";

import { AnimalPhoto } from "@/components/animal/animal-photo";

type PhotoGalleryProps = {
  name: string;
  species: string;
  urls: readonly string[];
};

// One large photo and, when there are more, a row to choose from.
export function PhotoGallery({ name, species, urls }: PhotoGalleryProps) {
  const [chosen, setChosen] = useState(0);
  const large = urls[chosen] ?? null;

  return (
    <div>
      {large === null ? (
        <AnimalPhoto
          url={null}
          name={name}
          species={species}
          className="aspect-[4/3] w-full rounded-2xl"
        />
      ) : (
        <Image
          src={large}
          alt={
            urls.length > 1
              ? `${name}, photo ${chosen + 1} of ${urls.length}`
              : name
          }
          width={1200}
          height={900}
          unoptimized
          preload
          className="aspect-[4/3] w-full rounded-2xl bg-mist object-cover"
        />
      )}
      {urls.length > 1 ? (
        <ul aria-label="Photos" className="mt-3 grid grid-cols-5 gap-2 sm:gap-3">
          {urls.map((url, index) => (
            <li key={url}>
              <button
                type="button"
                aria-label={`Show photo ${index + 1}`}
                aria-pressed={index === chosen}
                onClick={() => setChosen(index)}
                className="block w-full overflow-hidden rounded-lg outline-offset-2 aria-pressed:outline-3 aria-pressed:outline-petrol"
              >
                <Image
                  src={url}
                  alt=""
                  width={200}
                  height={200}
                  unoptimized
                  className="aspect-square w-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
