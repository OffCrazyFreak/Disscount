import { readFileSync } from "node:fs";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { findPrices } from "@/lib/offline/prices/lookup/find-prices";

interface IExample {
  chains: {
    code: string;
    date: string;
    stores: string[];
    products: {
      id: number;
      stores: number[];
      prices: number[];
      specials: number[];
    }[];
  }[];
  file: string;
}

// The price worker's test writes this same example (worker/src/offline/format/shared-example.test.ts).
const example = JSON.parse(
  readFileSync(
    new URL("../../../../../../contracts/offline-prices.json", import.meta.url),
    "utf8",
  ),
) as IExample;

const file = Uint8Array.from(Buffer.from(example.file, "base64"));

function pricesOf(ids: number[]) {
  return example.chains.flatMap(({ code, date, stores, products }) =>
    products
      .filter(({ id }) => ids.includes(id))
      .flatMap((product) =>
        product.stores.map((slot, n) => ({
          productId: product.id,
          chain: code,
          store: stores[slot],
          date,
          priceCents: product.prices[n],
          specialCents: product.specials[n] || null,
        })),
      ),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-25T00:00:00Z"));
});

afterEach(() => vi.useRealTimers());

it("expires each chain independently even in the same file", () => {
  vi.setSystemTime(new Date("2027-01-06T23:59:59.999Z"));
  expect(findPrices(file, new Set([7]))).toEqual(
    pricesOf([7]).filter(({ chain }) => chain === "konzum"),
  );
  vi.advanceTimersByTime(1);
  expect(findPrices(file, new Set([7]))).toEqual([]);
});

it.each([[[7]], [[130]], [[99999]], [[7, 99999]], [[8]]])(
  "finds what every store asks for products %j",
  (ids) => {
    expect(findPrices(file, new Set(ids))).toEqual(pricesOf(ids));
  },
);
