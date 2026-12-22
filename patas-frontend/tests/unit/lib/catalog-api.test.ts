import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getCatalogAnimals } from "@/lib/catalog-api";

const rex = {
  id: "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e",
  species: "dog",
  name: "Rex",
  owner_id: "owner-1",
  owner_name: "Ana",
  owner_username: "ana",
  age_in_months: 48,
  adoption_status: "available",
  is_removed_by_admin: false,
  admin_removal_reason: null,
  size: "medium",
  district: "porto",
  photo_url: "https://photos.test/rex.jpg",
};

// Only the network is replaced.
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getCatalogAnimals", () => {
  it("asks for the filtered page and returns it with the total of all pages", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json([rex], { headers: { "X-Total-Count": "30" } }),
    );

    expect(await getCatalogAnimals({ species: "dog" }, 2)).toEqual({
      animals: [rex],
      total: 30,
    });
    expect(String(fetchMock.mock.calls[0][0])).toMatch(
      /\/animals\?species=dog&page=2$/,
    );
  });

  it("accepts an animal whose optional details nobody filled in", async () => {
    const bare = {
      ...rex,
      age_in_months: null,
      size: null,
      district: null,
      photo_url: null,
    };
    fetchMock.mockResolvedValueOnce(Response.json([bare]));

    expect((await getCatalogAnimals({}, 1)).animals).toEqual([bare]);
  });

  it("counts the animals it received when the total is missing", async () => {
    fetchMock.mockResolvedValueOnce(Response.json([rex]));

    expect((await getCatalogAnimals({}, 1)).total).toBe(1);
  });

  it("fails with the status when the backend answers with an error", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));

    await expect(getCatalogAnimals({}, 1)).rejects.toThrow("503");
  });

  it.each([
    ["something that is not a list", { animals: [rex] }],
    ["an entry that is not an animal", [rex, null]],
    ["an animal with a missing name", [{ ...rex, name: undefined }]],
    ["an animal with a wrong age", [{ ...rex, age_in_months: "4 years" }]],
  ])("rejects %s", async (_case, body) => {
    fetchMock.mockResolvedValueOnce(Response.json(body));

    await expect(getCatalogAnimals({}, 1)).rejects.toThrow("invalid data");
  });
});
