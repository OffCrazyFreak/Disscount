import { describe, expect, it } from "vitest";
import {
  mergeCityPrices,
  reduceByCity,
} from "@/lib/cijene-api/location-prices/reduce-prices";
import type { StorePrice } from "@/lib/cijene-api/schemas";
import { storePrice } from "@/lib/cijene-api/location-prices/test-rows";

async function* pages(...answers: StorePrice[][]) {
  yield* answers;
}

describe("reduceByCity", () => {
  it("adds up pages and lets go of each before asking for the next", async () => {
    const page = [storePrice("1", "Zagreb", 2)];

    async function* emptiedAfterUse() {
      yield page;
      page.length = 0;
      yield [storePrice("1", "Zagreb", 5), storePrice("2", "Zagreb", 1)];
    }

    const byCity = await reduceByCity(emptiedAfterUse());

    expect(byCity.get("Zagreb")).toEqual(
      new Map([
        ["1", { min: 2, max: 5 }],
        ["2", { min: 1, max: 1 }],
      ]),
    );
  });

  it("keeps the lowest and highest price per EAN in each city", async () => {
    const byCity = await reduceByCity(
      pages([
        storePrice("1", "Zagreb", 2),
        storePrice("1", "Zagreb", 3, 1.5),
        storePrice("1", "Split", 4),
      ]),
    );

    expect(byCity.get("Zagreb")?.get("1")).toEqual({ min: 1.5, max: 2 });
    expect(byCity.get("Split")?.get("1")).toEqual({ min: 4, max: 4 });
  });

  it("counts only exact city names, not upstream's substring matches", async () => {
    const byCity = await reduceByCity(
      pages([
        storePrice("1", "Sesvete", 2),
        storePrice("1", "Sesvete - Kraljevec", 9),
      ]),
      new Set(["Sesvete"]),
    );

    expect([...byCity.keys()]).toEqual(["Sesvete"]);
    expect(byCity.get("Sesvete")?.get("1")).toEqual({ min: 2, max: 2 });
  });

  it("returns an empty city when a requested one has no prices", async () => {
    const byCity = await reduceByCity(pages([]), new Set(["Vis"]));

    expect(byCity.get("Vis")?.size).toBe(0);
  });

  it("skips rows without a city or a readable price", async () => {
    const byCity = await reduceByCity(
      pages([storePrice("1", null, 2), storePrice("1", "Pula", null)]),
    );

    expect(byCity.size).toBe(0);
  });
});

describe("mergeCityPrices", () => {
  it("widens each range across cities", () => {
    const merged = mergeCityPrices([
      new Map([["1", { min: 2, max: 3 }]]),
      new Map([
        ["1", { min: 1, max: 2 }],
        ["2", { min: 5, max: 5 }],
      ]),
    ]);

    expect(merged).toEqual({
      "1": { min: 1, max: 3 },
      "2": { min: 5, max: 5 },
    });
  });
});
