import { describe, expect, it } from "vitest";

import { resolveCategoryPick } from "@/features/products/utils/facets/category-pick";

describe("resolveCategoryPick", () => {
  it("narrows a picked aisle to the type picked under it", () => {
    expect(
      resolveCategoryPick(
        ["dairy-eggs", "bakery"],
        ["dairy-eggs", "bakery", "dairy-eggs/milk"],
      ),
    ).toEqual(["bakery", "dairy-eggs/milk"]);
  });

  it("widens picked types to the aisle picked over them", () => {
    expect(
      resolveCategoryPick(
        ["dairy-eggs/milk", "bakery/bread"],
        ["dairy-eggs/milk", "bakery/bread", "dairy-eggs"],
      ),
    ).toEqual(["bakery/bread", "dairy-eggs"]);
  });

  it("keeps the aisle when it is picked together with its types", () => {
    expect(resolveCategoryPick([], ["bakery", "bakery/bread"])).toEqual([
      "bakery",
    ]);
  });

  it("keeps a picked aisle when select all adds its types with others", () => {
    expect(
      resolveCategoryPick(
        ["bakery"],
        ["bakery", "bakery/bread", "bakery/rolls", "pets"],
      ),
    ).toEqual(["bakery", "pets"]);
  });

  it("leaves the rest alone when a pick is removed", () => {
    expect(
      resolveCategoryPick(["bakery/bread", "pets"], ["bakery/bread"]),
    ).toEqual(["bakery/bread"]);
  });
});
