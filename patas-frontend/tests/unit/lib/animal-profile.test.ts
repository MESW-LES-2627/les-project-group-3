import { describe, expect, it } from "vitest";
import {
  ageLabel,
  animalSummary,
  districtLabel,
  sizeLabel,
  speciesLabel,
} from "@/lib/animal-profile";

describe("districtLabel", () => {
  it("shows the district's name as written, with its accents", () => {
    expect(districtLabel("braganca")).toBe("Bragança");
  });

  it("shows a value it does not know as it came, instead of nothing", () => {
    expect(districtLabel("atlantis")).toBe("atlantis");
  });
});

describe("ageLabel", () => {
  it.each([
    [0, "Under 1 month"],
    [1, "1 month"],
    [11, "11 months"],
    [12, "1 year"],
    [13, "1 year 1 month"],
    [24, "2 years"],
    [30, "2 years 6 months"],
  ])("says %i months as people do: %s", (months, label) => {
    expect(ageLabel(months)).toBe(label);
  });
});

describe("speciesLabel and sizeLabel", () => {
  it("shows the options' own words", () => {
    expect(speciesLabel("dog")).toBe("Dog");
    expect(sizeLabel("medium")).toBe("Medium");
  });

  it("does not show a bare Other, which says nothing beside a name", () => {
    expect(speciesLabel("other")).toBe("Other animal");
  });

  it("shows a value it does not know as it came", () => {
    expect(speciesLabel("dragon")).toBe("dragon");
    expect(sizeLabel("huge")).toBe("huge");
  });
});

describe("animalSummary", () => {
  it("says what, how old and where, leaving out what nobody said", () => {
    expect(
      animalSummary({ species: "cat", age_in_months: 8, district: "braganca" }),
    ).toBe("Cat, 8 months, Bragança");
    expect(
      animalSummary({ species: "cat", age_in_months: null, district: null }),
    ).toBe("Cat");
  });
});
