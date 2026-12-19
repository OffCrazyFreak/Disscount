import { describe, expect, it } from "vitest";

import type { PriceHistory } from "@/lib/api/schemas";
import { historyChains, historyDays } from "@/lib/cijene-api/history-days";

function point(date: string, cents: number | null, stores = 2) {
  const money = cents === null ? null : { amountCents: cents, currency: "EUR" };

  return { date, avgPrice: money, minPrice: money, maxPrice: money, stores };
}

const HISTORY: PriceHistory = {
  from: "2026-12-01",
  to: "2026-12-05",
  items: [
    {
      key: "3850000000001",
      canonicalKey: "3850000000001",
      chains: [
        {
          chain: "konzum",
          points: [point("2026-12-01", 129), point("2026-12-03", 99)],
        },
        {
          chain: "spar",
          points: [point("2026-12-02", 140, 1), point("2026-12-04", null, 0)],
        },
      ],
    },
  ],
  coverage: [
    { chain: "konzum", missingDates: ["2026-12-02"] },
    { chain: "spar", missingDates: [] },
  ],
  meta: { version: "2026-12-05|2026-12-05T14:07:32Z" },
};

describe("historyDays", () => {
  it("holds each chain's price until it changes, with a gap on a missing file, before the first price and after the end", () => {
    const days = historyDays(HISTORY, "03850000000001");

    expect(
      days.map(
        (day) =>
          `${day.date} ${Object.entries(day.chains)
            .map(([chain, { price, stores }]) => `${chain}=${price}/${stores}`)
            .join(",")}`,
      ),
    ).toEqual([
      "2026-12-01 konzum=1.29/2",
      "2026-12-02 spar=1.4/1",
      "2026-12-03 konzum=0.99/2,spar=1.4/1",
      "2026-12-04 konzum=0.99/2",
      "2026-12-05 konzum=0.99/2",
    ]);
    expect(historyChains(days)).toEqual(["konzum", "spar"]);
  });

  it("gives empty days for a product the answer does not hold", () => {
    expect(historyDays(HISTORY, "123")).toHaveLength(5);
    expect(historyChains(historyDays(HISTORY, "123"))).toEqual([]);
  });
});
