"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

// Open and close for a menu button and its panel (Task #175). It closes on Escape,
// on a press outside both, when a link in the panel is chosen (`close`), and when
// the page changes, since the header stays mounted across a client-side
// navigation. Component wiring, checked by hand like the components using it.
export function useDismissable() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const pathname = usePathname();
  const shownFor = useRef(pathname);

  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((value) => !value), []);

  useEffect(() => {
    if (shownFor.current === pathname) {
      return;
    }
    shownFor.current = pathname;
    setOpen(false);
  }, [pathname]);

  // A closed panel is inert: if the focus was inside it, it would drop to the page.
  // Send it back to the button instead (Escape, a chosen link, a page change).
  useEffect(() => {
    if (!open && panelRef.current?.contains(document.activeElement)) {
      buttonRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (
        !buttonRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  return { open, toggle, close, buttonRef, panelRef };
}
