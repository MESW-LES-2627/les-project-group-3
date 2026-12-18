"use client";

import {
  ChevronDown,
  Inbox,
  MessageCircle,
  PawPrint,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, type CSSProperties, type ReactNode } from "react";

import { LogoutButton } from "@/components/logout-button";
import {
  ALL_LINKS,
  MY_LINKS,
  PUBLIC_LINKS,
  currentLink,
} from "@/lib/navigation";
import { useDismissable } from "./use-dismissable";

const ICONS: Record<string, LucideIcon> = {
  "/animals/mine": PawPrint,
  "/requests": Inbox,
  "/conversations": MessageCircle,
  "/profile": UserRound,
};

type Props = {
  name: string;
  // Reports for platform admins, drawn on the server; null for everyone else.
  reportsLink: ReactNode;
};

// Task #175: everything that is mine behind one button, so the header keeps only
// what anyone can use. The panel stays mounted so it can slide in and out.
export function MyPatasMenu({ name, reportsLink }: Props) {
  const { open, toggle, close, buttonRef, panelRef } = useDismissable();
  const current = currentLink(usePathname(), ALL_LINKS);
  const mine = MY_LINKS.find((link) => link.href === current?.href) ?? null;
  const panelId = useId();

  return (
    // From a small tablet up the panel hangs from the button; on a phone it hangs
    // from the header (the nearest positioned box) and spans its width.
    <div className="sm:relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={panelId}
        data-open={open}
        className="menu-button inline-flex min-h-10 items-center gap-2 rounded-full bg-forest py-1.5 pl-1.5 pr-3 text-sm font-semibold text-white transition hover:bg-leaf focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest data-[open=true]:ring-4 data-[open=true]:ring-leaf/25"
      >
        <span className="menu-paw grid size-7 place-items-center rounded-full bg-sunlight text-forest">
          <PawPrint aria-hidden className="size-4" />
        </span>
        <span>My Patas</span>
        {mine ? (
          <span className="hidden font-normal text-white/80 md:inline">
            · {mine.label}
          </span>
        ) : null}
        <ChevronDown aria-hidden className="menu-chevron size-4" />
      </button>

      <div
        ref={panelRef}
        id={panelId}
        inert={!open}
        data-open={open}
        className="menu-panel absolute inset-x-3 top-full z-40 mt-2 rounded-2xl border border-line bg-surface p-3 shadow-[0_12px_32px_rgba(24,59,50,0.14)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-[calc(100%+0.5rem)] sm:w-80"
      >
        <nav
          aria-label="Browse"
          className="mb-3 grid grid-cols-2 gap-2 sm:hidden"
        >
          {PUBLIC_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={close}
              aria-current={current?.href === link.href ? "page" : undefined}
              className="flex min-h-11 items-center justify-center rounded-xl border border-line text-sm font-semibold text-forest aria-[current=page]:border-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <p className="truncate px-1 pb-2.5 text-sm text-muted">Hello, {name}</p>

        <nav aria-label="My Patas">
          <ul className="grid grid-cols-2 gap-2">
            {MY_LINKS.map((link, index) => {
              const Icon = ICONS[link.href];
              const here = current?.href === link.href;
              return (
                <li
                  key={link.href}
                  className="menu-tile"
                  // The CSS waits this long before showing the tile, except with
                  // reduced motion.
                  style={
                    { "--tile-delay": `${40 * (index + 1)}ms` } as CSSProperties
                  }
                >
                  <Link
                    href={link.href}
                    onClick={close}
                    aria-current={here ? "page" : undefined}
                    className={`block h-full rounded-xl border p-3 transition hover:border-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
                      here ? "border-forest bg-leaf-tint" : "border-line"
                    }`}
                  >
                    {Icon ? (
                      <Icon aria-hidden className="mb-1.5 size-5 text-leaf" />
                    ) : null}
                    <span className="block text-sm font-semibold text-forest">
                      {link.label}
                    </span>
                    {link.hint ? (
                      <span className="mt-0.5 block text-xs text-muted">
                        {link.hint}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="mt-3 flex items-center justify-between gap-3 border-t border-line px-1 pt-3">
          <div className="text-sm">{reportsLink}</div>
          <LogoutButton />
        </div>
      </div>
    </div>
  );
}
