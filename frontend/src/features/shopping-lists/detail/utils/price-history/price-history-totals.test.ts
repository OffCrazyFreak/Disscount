import { describe, expect, it } from "vitest";

import { calculateTotalPriceChange } from "@/features/shopping-lists/detail/utils/price-history/price-history-totals";
import type { ChartDataPoint } from "@/typings/chart-data";

describe("calculateTotalPriceChange", () => {
  it("compares the first and last day's sums", () => {
    const chart: ChartDataPoint[] = [
      { date: "2026-11-01", milk: 1, bread: 2 },
      { date: "2026-11-15", milk: 9, bread: 9 },
      { date: "2026-11-30", milk: 1.5, bread: 2.5 },
    ];

    const change = calculateTotalPriceChange(chart, ["milk", "bread"]);

    expect(change?.difference).toBe(1);
    expect(change?.percentage).toBeCloseTo(33.33);
  });

  it("leaves out a product priced on only one of the two dates", () => {
    const chart: ChartDataPoint[] = [
      { date: "2026-11-01", milk: 1 },
      { date: "2026-11-30", milk: 1.2, bread: 5 },
    ];

    const change = calculateTotalPriceChange(chart, ["milk", "bread"]);

    expect(change?.difference).toBe(0.2);
    expect(change?.percentage).toBeCloseTo(20);
  });

  it("leaves out a product whose price is not a finite number", () => {
    const chart: ChartDataPoint[] = [
      { date: "2026-11-01", milk: 1, bread: Number.NaN },
      { date: "2026-11-30", milk: 2, bread: 3 },
    ];

    expect(
      calculateTotalPriceChange(chart, ["milk", "bread"])?.difference,
    ).toBe(1);
  });

  it("has no change without data or without a product priced on both dates", () => {
    expect(calculateTotalPriceChange([], ["milk"])).toBeNull();
    expect(
      calculateTotalPriceChange(
        [
          { date: "2026-11-01", milk: 1 },
          { date: "2026-11-30", bread: 2 },
        ],
        ["milk", "bread"],
      ),
    ).toBeNull();
  });
});
