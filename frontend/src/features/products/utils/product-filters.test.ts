import { describe, expect, it } from "vitest";

import { brandKey } from "@/features/products/utils/brand-key";
import { canonicalizeSelection } from "@/features/products/utils/product-filters";

describe("canonicalizeSelection", () => {
  it("matches a place despite its accents and case", () => {
    expect(canonicalizeSelection(["dakovo"], ["Đakovo"])).toEqual(["Đakovo"]);
  });

  it("never takes a brand for another that differs by an accent", () => {
    expect(canonicalizeSelection(["Kraš"], ["Kras"], brandKey)).toEqual([
      "Kraš",
    ]);
    expect(canonicalizeSelection(["KRAŠ"], ["Kras", "Kraš"], brandKey)).toEqual(
      ["Kraš"],
    );
  });
});
