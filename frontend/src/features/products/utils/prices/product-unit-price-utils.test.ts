import { describe, expect, it } from "vitest";

import {
  getMinPricePerUnit,
  getPricePerUnit,
} from "@/features/products/utils/prices/product-unit-price-utils";
import { chain, product } from "@/test/fixtures/price-fixtures";

describe("getPricePerUnit", () => {
  it("divides the price by the pack quantity", () => {
    expect(getPricePerUnit(2.4, 0.5)).toBe(4.8);
  });

  it("has no unit price without a price or a positive, finite quantity", () => {
    expect(getPricePerUnit(null, 1)).toBeUndefined();
    expect(getPricePerUnit(2.4, 0)).toBeUndefined();
    expect(getPricePerUnit(2.4, -1)).toBeUndefined();
    expect(getPricePerUnit(2.4, Number.NaN)).toBeUndefined();
  });

  it("keeps a free product at zero per unit", () => {
    expect(getPricePerUnit(0, 2)).toBe(0);
  });
});

describe("getMinPricePerUnit", () => {
  it("reads the quantity cijene-api sends as text", () => {
    const milk = product([chain("konzum", 1.2), chain("lidl", 0.9)], {
      quantity: "0.5",
    });

    expect(getMinPricePerUnit(milk)).toBe(1.8);
  });

  it("has no unit price when the quantity is not a number", () => {
    const loose = product([chain("konzum", 1.2)], { quantity: "kom" });

    expect(getMinPricePerUnit(loose)).toBeUndefined();
  });
});
