import Link from "next/link";

export type LinkTab = { href: string; label: string; current: boolean };

// Tabs that are pages: the selected one is a piece of enamel.
export function LinkTabs({
  label,
  tabs,
}: {
  label: string;
  tabs: readonly LinkTab[];
}) {
  return (
    <nav
      aria-label={label}
      className="mb-stack flex w-full gap-1 rounded-xl bg-mist p-1 sm:w-fit"
    >
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.current ? "page" : undefined}
          className={`flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-lg px-3 text-center text-[0.9375rem] font-bold leading-tight transition-colors sm:flex-none sm:px-5 ${
            tab.current
              ? "bg-petrol text-white"
              : "text-ink hover:bg-white/80"
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
