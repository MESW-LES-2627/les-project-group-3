"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId } from "react";

import { buttonClass } from "@/components/ui/button-class";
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
        className="grid size-11 place-items-center rounded-lg transition-colors hover:bg-white/10"
      >
        <Icon aria-hidden className="size-6" />
      </button>
      <div
        ref={panelRef}
        id={panelId}
        inert={!open}
        data-open={open}
        className="menu-panel absolute inset-x-3 top-full z-40 mt-2 rounded-2xl bg-surface p-3 text-ink shadow-[0_20px_48px_-10px_rgb(16_39_46/0.5)] [--focus-ring:var(--color-petrol)]"
      >
        <nav aria-label="Mobile navigation" className="grid gap-2">
          {PUBLIC_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={close}
              aria-current={current?.href === link.href ? "page" : undefined}
              className="flex min-h-12 items-center rounded-lg bg-mist px-4 font-bold aria-[current=page]:bg-petrol aria-[current=page]:text-white"
            >
              {link.label}
            </Link>
          ))}
          <Link
            href="/register"
            onClick={close}
            className={buttonClass("accent")}
          >
            Join Patas
          </Link>
        </nav>
      </div>
    </div>
  );
}
