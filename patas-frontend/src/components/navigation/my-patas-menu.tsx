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
import { useId, type ReactNode } from "react";

import { PeekingAnimal } from "@/components/brand/animals";
import { LogoutButton } from "@/components/logout-button";
import { buttonClass } from "@/components/ui/button-class";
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
        className={buttonClass("accent", "sm")}
      >
        My Patas
        {mine ? (
          <span className="hidden font-medium md:inline">{mine.label}</span>
        ) : null}
        <ChevronDown aria-hidden className="menu-chevron size-4" />
      </button>

      <div
        ref={panelRef}
        id={panelId}
        inert={!open}
        data-open={open}
        className="menu-panel absolute inset-x-3 top-full z-40 mt-2 overflow-hidden rounded-2xl bg-surface text-ink shadow-[0_20px_48px_-10px_rgb(16_39_46/0.5)] [--focus-ring:var(--color-petrol)] sm:inset-x-auto sm:right-0 sm:top-[calc(100%+0.75rem)] sm:w-88"
      >
        <div className="flex items-end justify-between gap-3 bg-mist pl-5 pr-3 pt-4">
          <p className="min-w-0 truncate pb-4 font-sign text-3xl font-extrabold leading-none">
            Hello, {name}
          </p>
          <div aria-hidden className="shrink-0 overflow-hidden">
            <PeekingAnimal species="cat" className="menu-peek -mb-px w-24" />
          </div>
        </div>

        <nav
          aria-label="Browse"
          className="grid grid-cols-2 gap-2 px-3 pt-3 sm:hidden"
        >
          {PUBLIC_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={close}
              aria-current={current?.href === link.href ? "page" : undefined}
              className="flex min-h-12 items-center justify-center rounded-lg bg-mist px-2 text-center font-bold leading-tight aria-[current=page]:bg-petrol aria-[current=page]:text-white"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <nav aria-label="My Patas" className="p-3">
          <ul className="grid gap-1">
            {MY_LINKS.map((link) => {
              const Icon = ICONS[link.href];
              const here = current?.href === link.href;
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={close}
                    aria-current={here ? "page" : undefined}
                    className="group flex min-h-14 items-center gap-3.5 rounded-xl px-3 py-2 transition-colors hover:bg-mist aria-[current=page]:bg-petrol aria-[current=page]:text-white"
                  >
                    {Icon ? (
                      <Icon
                        aria-hidden
                        className="size-6 shrink-0 text-petrol group-aria-[current=page]:text-apricot"
                      />
                    ) : null}
                    <span className="min-w-0">
                      <span className="block font-bold leading-tight">
                        {link.label}
                      </span>
                      {link.hint ? (
                        <span className="block text-sm leading-tight text-muted group-aria-[current=page]:text-white/85">
                          {link.hint}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-3">
          <div>{reportsLink}</div>
          <LogoutButton />
        </div>
      </div>
    </div>
  );
}
