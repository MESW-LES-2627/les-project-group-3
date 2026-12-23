import Image from "next/image";

import { personInitials } from "@/lib/profile";

// A person's photo, or their initials.
export function PersonPhoto({
  url,
  name,
  className = "size-14 text-lg",
}: {
  url: string | null;
  name: string;
  className?: string;
}) {
  if (url) {
    return (
      <Image
        src={url}
        alt={`${name} profile photo`}
        width={112}
        height={112}
        unoptimized
        className={`shrink-0 rounded-full object-cover ${className}`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full bg-apricot font-extrabold ${className}`}
    >
      {personInitials(name)}
    </span>
  );
}
