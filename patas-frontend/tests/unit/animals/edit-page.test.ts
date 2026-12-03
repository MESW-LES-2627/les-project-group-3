import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  redirect: vi.fn(),
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
  }) => createElement("a", { href, ...props }, children),
}));
vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      getSession: vi.fn(async () => ({ user: { id: "owner-id" } })),
      getToken: vi.fn(async () => ({ token: "owner-token" })),
    },
  },
}));
vi.mock("@/lib/backend", () => ({
  backendUrl: () => "https://backend.test",
}));
vi.mock("@/components/animal/animal-form", () => ({
  AnimalForm: () => createElement("form"),
}));

import EditAnimalPage from "@/app/animals/[id]/edit/page";

async function markup(element: ReactElement): Promise<string> {
  const stream = await renderToReadableStream(element);
  return new Response(stream).text();
}

describe("EditAnimalPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the administrator's removal notice for the owner", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            id: "64b27c63-c8c7-4f1f-b8eb-196170fb7ca6",
            name: "Cenoura",
            adoption_status: "available",
            is_removed_by_admin: true,
            admin_removal_reason: "Repeated violations",
          }),
          { status: 200 },
        ),
      ),
    );

    const html = await markup(
      createElement(EditAnimalPage, {
        params: Promise.resolve({
          id: "64b27c63-c8c7-4f1f-b8eb-196170fb7ca6",
        }),
      }),
    );

    expect(html).toContain("This listing has been removed by an administrator.");
    expect(html).toContain("Repeated violations");
  });
});
