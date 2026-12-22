// While the server is still fetching: a pulsing plate and a line saying what for.
export function Loading({ children }: { children: string }) {
  return (
    <div role="status" className="flex items-center gap-4 py-10 text-muted">
      <span
        aria-hidden="true"
        className="h-8 w-20 shrink-0 rounded-md border-[3px] border-white bg-line outline-2 outline-line motion-safe:animate-pulse"
      />
      {children}
    </div>
  );
}
