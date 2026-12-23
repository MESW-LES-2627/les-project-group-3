import { backendUrl } from "@/lib/backend";
import { catalogQuery, type CatalogFilters } from "@/lib/catalog-filters";
import { totalFromHeader } from "@/lib/catalog-page";

export type CatalogAnimal = {
  id: string;
  species: string;
  name: string;
  owner_id: string;
  owner_name: string;
  owner_username: string;
  age_in_months: number | null;
  adoption_status: string;
  is_removed_by_admin: boolean;
  admin_removal_reason: string | null;
  size: string | null;
  district: string | null;
  photo_url: string | null;
};

function isAnimal(value: unknown): value is CatalogAnimal {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const animal = value as Record<string, unknown>;
  return (
    typeof animal.id === "string" &&
    typeof animal.species === "string" &&
    typeof animal.name === "string" &&
    typeof animal.owner_id === "string" &&
    typeof animal.owner_name === "string" &&
    typeof animal.owner_username === "string" &&
    (animal.age_in_months === null || typeof animal.age_in_months === "number") &&
    typeof animal.adoption_status === "string" &&
    typeof animal.is_removed_by_admin === "boolean" &&
    (animal.admin_removal_reason === null ||
      typeof animal.admin_removal_reason === "string") &&
    (animal.size === null || typeof animal.size === "string") &&
    (animal.district === null || typeof animal.district === "string") &&
    (animal.photo_url === null || typeof animal.photo_url === "string")
  );
}

// One page of the public catalog, for the catalog itself and the home page.
export async function getCatalogAnimals(
  filters: CatalogFilters,
  page: number,
): Promise<{ animals: CatalogAnimal[]; total: number }> {
  const response = await fetch(
    `${backendUrl()}/animals${catalogQuery(filters, page)}`,
    { cache: "no-store" },
  );

  if (!response.ok) {
    throw new Error(`Unable to load animals: backend returned ${response.status}`);
  }

  const payload: unknown = await response.json();
  if (!Array.isArray(payload) || !payload.every(isAnimal)) {
    throw new Error("Unable to load animals: backend returned invalid data");
  }

  const total = totalFromHeader(response.headers.get("X-Total-Count"));
  return { animals: payload, total: total ?? payload.length };
}
