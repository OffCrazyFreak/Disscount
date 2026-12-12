import { describe, expect, it } from "vitest";

import { calculateYAxisTicks } from "@/features/shopping-lists/detail/utils/price-history/price-history-axis";

describe("calculateYAxisTicks", () => {
  it("keeps the top tick of a cent-step axis", () => {
    const ticks = calculateYAxisTicks([
      { date: "2026-11-01", milk: 0.15 },
      { date: "2026-11-02", milk: 0.155 },
    ]);

    expect(ticks).toEqual([0.14, 0.15, 0.16, 0.17]);
  });

  it("gives no ticks without prices", () => {
    expect(calculateYAxisTicks([])).toEqual([]);
  });
});
