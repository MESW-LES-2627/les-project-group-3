import Form from "next/form";
import Link from "next/link";
import { Fragment } from "react";

import { buttonClass } from "@/components/ui/button-class";
import {
  AGE_GROUP_OPTIONS,
  DISTRICT_OPTIONS,
  SIZE_OPTIONS,
  SPECIES_OPTIONS,
} from "@/lib/animal-profile";
import { catalogQuery, type CatalogFilters } from "@/lib/catalog-filters";

function FilterSelect({
  label,
  name,
  value,
  options,
}: {
  label: string;
  name: string;
  value: string | undefined;
  options: readonly { value: string; label: string }[];
}) {
  return (
    <label className="flex flex-col gap-1 font-bold">
      {label}
      <select
        name={name}
        defaultValue={value ?? ""}
        className="field"
      >
        <option value="">Any</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function CatalogFilterForm({ filters }: { filters: CatalogFilters }) {
  return (
    <Form
      action="/animals"
      scroll={false}
      aria-label="Filter animals"
      className="mb-section grid grid-cols-2 gap-x-3 gap-y-4 border-b border-line pb-8 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] lg:items-end"
    >
      {/* A new key when the URL changes, so the selects show the applied
          filters after Clear or the back button too. */}
      <Fragment key={catalogQuery(filters)}>
        <FilterSelect
          label="Species"
          name="species"
          value={filters.species}
          options={SPECIES_OPTIONS}
        />
        <FilterSelect
          label="Size"
          name="size"
          value={filters.size}
          options={SIZE_OPTIONS}
        />
        <FilterSelect
          label="Age group"
          name="age_group"
          value={filters.age_group}
          options={AGE_GROUP_OPTIONS}
        />
        <FilterSelect
          label="District"
          name="district"
          value={filters.district}
          options={DISTRICT_OPTIONS}
        />
      </Fragment>
      <div className="col-span-2 flex items-center gap-4 lg:col-span-1">
        <button
          type="submit"
          className={buttonClass()}
        >
          Apply filters
        </button>
        {Object.keys(filters).length > 0 && (
          <Link
            href="/animals"
            className="link"
          >
            Clear filters
          </Link>
        )}
      </div>
    </Form>
  );
}
