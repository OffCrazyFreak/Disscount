import { describe, expect, it } from "vitest";

import { aislePath, typePath } from "@/utils/links/category-links";

describe("category links", () => {
  it("leaves the page out on page 1", () => {
    expect(aislePath("pekarski-proizvodi")).toBe(
      "/categories/pekarski-proizvodi",
    );
    expect(typePath("pekarski-proizvodi", "kruh", 1)).toBe(
      "/categories/pekarski-proizvodi/kruh",
    );
  });

  it("keeps later pages in the query", () => {
    expect(aislePath("pekarski-proizvodi", 3)).toBe(
      "/categories/pekarski-proizvodi?page=3",
    );
    expect(typePath("pekarski-proizvodi", "kruh", 2)).toBe(
      "/categories/pekarski-proizvodi/kruh?page=2",
    );
  });
});
