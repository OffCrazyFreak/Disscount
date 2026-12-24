import { expect, it } from "vitest";

import { decodePrices } from "../../../test/decode-prices.js";

import { chainBlock, type IExampleChain } from "../../../test/chain-block.js";

import { encodePrices } from "./encode-prices.js";

// The same numbers every run, spread enough to meet every branch.
function randomNumbers(seed: number) {
  let state = seed;

  return (below: number) => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
}

function randomChain(code: string, storeCount: number): IExampleChain {
  const random = randomNumbers(storeCount + 7);
  let id = 0;

  return {
    code,
    date: "2026-12-24",
    stores: Array.from({ length: storeCount }, (_, n) => `S${n}`),
    products: Array.from({ length: 200 }, () => {
      id += 1 + random(90_000);

      const usual = 50 + random(200_000);
      const stores = Array.from({ length: storeCount }, (_, n) => n).filter(
        (n) => n === id % storeCount || random(3) > 0,
      );
      const prices = stores.map(() =>
        random(4) === 0 ? random(300_000) : usual,
      );

      return {
        id,
        stores,
        prices,
        specials: prices.map((price) =>
          random(5) === 0 ? 1 + random(price + 50) : 0,
        ),
      };
    }),
  };
}

function expected({ code, date, stores, products }: IExampleChain) {
  return products.flatMap((product) =>
    product.stores.map(
      (slot, n) =>
        `${code} ${date} ${stores[slot]} ${product.id} ${product.prices[n]} ${product.specials[n] || "-"}`,
    ),
  );
}

it("keeps every price through the file", () => {
  const chains = [1, 7, 8, 9, 40].map((stores) =>
    randomChain(`chain${stores}`, stores),
  );

  expect(decodePrices(encodePrices(chains.map(chainBlock)))).toEqual(
    chains.flatMap(expected),
  );
});
