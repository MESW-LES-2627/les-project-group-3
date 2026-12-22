"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ALL_LINKS, PUBLIC_LINKS, currentLink } from "@/lib/navigation";

// Browse and Matchmaker, next to the logo from a small tablet up. On a phone they
// live in the menu instead.
export function HeaderNav() {
  const current = currentLink(usePathname(), ALL_LINKS);

  return (
    <nav aria-label="Main navigation" className="hidden gap-1 sm:flex">
      {PUBLIC_LINKS.map((link) => {
        const here = current?.href === link.href;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={here ? "page" : undefined}
            className="flex min-h-10 items-center rounded-lg px-3 font-bold transition-colors hover:bg-white/10 aria-[current=page]:bg-white aria-[current=page]:text-cobalt"
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
