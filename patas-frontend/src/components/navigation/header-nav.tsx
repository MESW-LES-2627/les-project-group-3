"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ALL_LINKS, PUBLIC_LINKS, currentLink } from "@/lib/navigation";

// Browse and Matchmaker, next to the logo from a small tablet up. On a phone they
// live in the menu instead.
export function HeaderNav() {
  const current = currentLink(usePathname(), ALL_LINKS);

  return (
    <nav aria-label="Main navigation" className="hidden sm:flex sm:gap-6">
      {PUBLIC_LINKS.map((link) => {
        const here = current?.href === link.href;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={here ? "page" : undefined}
            className={`relative rounded text-sm transition after:absolute after:inset-x-0 after:-bottom-1.5 after:h-0.5 after:rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest ${
              here
                ? "font-semibold text-forest after:bg-forest"
                : "font-medium text-muted after:bg-transparent hover:text-forest"
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
