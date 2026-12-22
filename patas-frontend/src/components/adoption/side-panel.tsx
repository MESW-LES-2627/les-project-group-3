"use client";

import { ChevronDown, PanelRightClose, PanelRightOpen, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

type Props = {
  title: string;
  children: ReactNode;
};

// A panel beside the chat that collapses into a tab on the chat's edge (US-21). On a
// small screen it is a button above the chat that opens the panel over it.
export function SidePanel({ title, children }: Props) {
  const [open, setOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const panelId = useId();
  const mobileId = useId();

  return (
    <>
      {/* Small screens: a button above the chat, the panel opens over it. */}
      <div className="order-first lg:hidden">
        <button
          type="button"
          aria-expanded={mobileOpen}
          aria-controls={mobileId}
          onClick={() => setMobileOpen((value) => !value)}
          className="flex min-h-12 w-full items-center justify-between rounded-xl bg-collar px-4 py-3 text-left font-bold"
        >
          {title}
          <ChevronDown
            aria-hidden="true"
            className={`size-5 transition-transform motion-reduce:transition-none ${mobileOpen ? "rotate-180" : ""}`}
          />
        </button>
        {mobileOpen ? (
          <div
            id={mobileId}
            className="fixed inset-x-4 top-24 bottom-4 z-40 overflow-y-auto rounded-2xl bg-surface p-5 shadow-[0_24px_64px_rgb(20_32_74/0.5)]"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-sign text-2xl font-extrabold leading-none">{title}</h2>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label={`Close ${title}`}
                className="grid size-10 place-items-center rounded-lg hover:bg-sky"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>
            {children}
          </div>
        ) : null}
      </div>

      {/* Large screens: a column beside the chat, or a tab on its edge. */}
      {open ? (
        <aside
          id={panelId}
          aria-label={title}
          className="hidden h-[36rem] w-88 shrink-0 flex-col overflow-hidden rounded-2xl bg-surface shadow-card lg:flex"
        >
          <div className="flex items-center justify-between bg-collar py-2.5 pl-5 pr-2.5">
            <h2 className="font-sign text-2xl font-extrabold leading-none">{title}</h2>
            <button
              type="button"
              aria-expanded
              aria-controls={panelId}
              onClick={() => setOpen(false)}
              aria-label={`Collapse ${title}`}
              className="grid size-10 place-items-center rounded-lg hover:bg-white/40"
            >
              <PanelRightClose aria-hidden="true" className="size-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-5">{children}</div>
        </aside>
      ) : (
        <button
          type="button"
          aria-expanded={false}
          aria-controls={panelId}
          onClick={() => setOpen(true)}
          className="hidden h-[36rem] w-12 shrink-0 flex-col items-center gap-4 rounded-2xl bg-collar py-4 font-bold hover:bg-collar-deep lg:flex"
        >
          <PanelRightOpen aria-hidden="true" className="size-5" />
          <span className="[writing-mode:vertical-rl]">{title}</span>
        </button>
      )}
    </>
  );
}
