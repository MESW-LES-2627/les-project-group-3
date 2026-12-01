import { PawPrint } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

type Props = {
  // The animal's first photo (photo_url from the backend), or null.
  url: string | null;
  name: string;
  // Size and shape of the box; the photo or the placeholder fills it.
  className: string;
  // Where clicking the photo leads; without it the photo is not a link.
  href?: string;
};

// The animal's photo, or the same placeholder everywhere when it has none (ADR 0032).
export function AnimalPhoto({ url, name, className, href }: Props) {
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
      className="flex size-full flex-col items-center justify-center gap-1 bg-leaf/5 text-xs text-muted"
    >
      <PawPrint aria-hidden="true" className="size-6 text-leaf/60" />
      <span aria-hidden="true">No photo yet</span>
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
      className={`block overflow-hidden focus-visible:outline-4 focus-visible:-outline-offset-4 focus-visible:outline-forest ${className}`}
    >
      {picture}
    </Link>
  );
}
