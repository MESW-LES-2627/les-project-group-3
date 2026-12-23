import type { ReactNode } from "react";

// A chapter of a long form: what it asks and why.
export function FormSection({
  title,
  why,
  children,
}: {
  title: string;
  why: string;
  children: ReactNode;
}) {
  return (
    <section className="py-section first:pt-0">
      <h2 className="font-sign text-4xl font-extrabold leading-none">{title}</h2>
      <p className="mt-2 max-w-prose text-muted">{why}</p>
      <div className="mt-stack">{children}</div>
    </section>
  );
}
