import { describe, expect, it } from "vitest";

import {
  calculatePriceChange,
  getPriceExtreme,
} from "@/utils/price/price-comparison";

describe("getPriceExtreme", () => {
  it("marks the lowest and the highest of a spread", () => {
    expect(getPriceExtreme(1.19, 1.19, 1.49)).toBe("min");
    expect(getPriceExtreme(1.49, 1.19, 1.49)).toBe("max");
    expect(getPriceExtreme(1.29, 1.19, 1.49)).toBeNull();
  });

  it("marks nothing when every chain asks the same price", () => {
    expect(getPriceExtreme(1.29, 1.29, 1.29)).toBeNull();
  });

  it("marks nothing when a price is missing or not a number", () => {
    expect(getPriceExtreme(null, 1.19, 1.49)).toBeNull();
    expect(getPriceExtreme(1.19, null, 1.49)).toBeNull();
    expect(getPriceExtreme(Number.NaN, Number.NaN, 1.49)).toBeNull();
  });
});

describe("calculatePriceChange", () => {
  it("gives a rise as a positive difference and an unsigned percentage", () => {
    expect(calculatePriceChange(2.5, 2)).toEqual({
      difference: 0.5,
      percentage: 25,
    });
  });

  it("gives a drop as a negative difference and an unsigned percentage", () => {
    expect(calculatePriceChange(1.5, 2)).toEqual({
      difference: -0.5,
      percentage: 25,
    });
  });

  it("rounds the difference to cents, hiding float noise", () => {
    expect(calculatePriceChange(0.3, 0.1).difference).toBe(0.2);
  });

  it("has no percentage when the old price was zero", () => {
    expect(calculatePriceChange(1, 0)).toEqual({
      difference: 1,
      percentage: null,
    });
  });
});
