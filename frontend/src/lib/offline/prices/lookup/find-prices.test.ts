import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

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

it.each([[[7]], [[130]], [[99999]], [[7, 99999]], [[8]]])(
  "finds what every store asks for products %j",
  (ids) => {
    expect(findPrices(file, new Set(ids))).toEqual(pricesOf(ids));
  },
);
