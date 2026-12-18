"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId } from "react";

import { ALL_LINKS, PUBLIC_LINKS, currentLink } from "@/lib/navigation";
import { useDismissable } from "./use-dismissable";

// Task #175: on a phone, signed out, Browse and Matchmaker behind a menu button,
// so the row keeps room for Log in and Join Patas.
export function PublicMenu() {
  const { open, toggle, close, buttonRef, panelRef } = useDismissable();
  const current = currentLink(usePathname(), ALL_LINKS);
  const panelId = useId();
  const Icon = open ? X : Menu;

  return (
    <div className="sm:hidden">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label="Menu"
        className="grid size-10 place-items-center rounded-xl text-forest transition hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
      >
        <Icon aria-hidden className="size-5" />
      </button>
      <div
        ref={panelRef}
        id={panelId}
        inert={!open}
        data-open={open}
        className="menu-panel absolute inset-x-3 top-full z-40 mt-2 rounded-2xl border border-line bg-surface p-3 shadow-[0_12px_32px_rgba(24,59,50,0.14)]"
      >
        <nav aria-label="Mobile navigation" className="grid gap-2">
          {PUBLIC_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={close}
              aria-current={current?.href === link.href ? "page" : undefined}
              className="flex min-h-11 items-center rounded-xl border border-line px-4 text-sm font-semibold text-forest aria-[current=page]:border-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
