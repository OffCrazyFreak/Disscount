import { describe, expect, it } from "vitest";

import { storedFilterValues } from "@/features/products/utils/facets/stored-filter-values";

const type = (value: string, count: number) => ({ value, name: value, count });
const aisles = [
  { ...type("dairy-eggs", 5), types: [type("dairy-eggs/milk", 5)] },
  { ...type("pets", 2), types: [type("pets/cat-treats", 2)] },
  { ...type("frozen", 0), types: [] },
];
const facet = {
  options: aisles.flatMap((aisle) => [
    aisle.value,
    ...aisle.types.map(({ value }) => value),
  ]),
  counts: { "dairy-eggs": 5, pets: 2, frozen: 0 },
  selected: [],
  disabled: false,
  aisles,
};

describe("storedFilterValues", () => {
  it("stores no category once every aisle with a match is chosen, though folded types are not", () => {
    expect(
      storedFilterValues(
        facet,
        ["dairy-eggs", "dairy-eggs/milk", "pets"],
        true,
      ),
    ).toEqual([]);
  });

  it("keeps a pick that leaves an aisle out", () => {
    expect(
      storedFilterValues(facet, ["dairy-eggs/milk", "pets"], true),
    ).toEqual(["dairy-eggs/milk", "pets"]);
  });
});
