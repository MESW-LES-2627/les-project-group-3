import Link from "next/link";

import { LogoMark } from "@/components/brand/logo";
import { PUBLIC_LINKS } from "@/lib/navigation";

const LINKS = [...PUBLIC_LINKS, { href: "/animals/new", label: "Publish an animal" }];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-cobalt">
            <LogoMark className="w-8" />
          </span>
          <span className="leading-snug">
            <span className="block font-bold">Patas</span>
            <span className="block text-sm text-muted">
              Free for adopters and for people rehoming an animal.
            </span>
          </span>
        </p>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-6 gap-y-1">
            {LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="inline-flex min-h-10 items-center rounded font-bold hover:text-cobalt hover:underline hover:underline-offset-4"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
