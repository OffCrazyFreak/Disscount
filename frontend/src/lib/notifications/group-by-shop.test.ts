import { describe, expect, it } from "vitest";

import { groupByShop } from "@/lib/notifications/group-by-shop";
import { priceDrop, shopPrice } from "@/test/fixtures/bell-fixtures";

function outline(...args: Parameters<typeof groupByShop>) {
  return groupByShop(...args).map((shop) => [
    shop.chain,
    ...shop.offers.map(({ drop }) => drop.name),
  ]);
}

describe("groupByShop", () => {
  it("puts a product under every shop it is on offer in, the shop with the most first", () => {
    expect(
      outline([
        priceDrop("Kava", [shopPrice("lidl", 240), shopPrice("konzum", 250)]),
        priceDrop("Mlijeko", [shopPrice("lidl", 200)]),
      ]),
    ).toEqual([
      ["lidl", "Mlijeko", "Kava"],
      ["konzum", "Kava"],
    ]);
  });

  it("orders offers by percent saved in that shop, not by euros", () => {
    expect(
      outline([
        priceDrop("Ulje", [shopPrice("spar", 800)], { usualCents: 1000 }),
        priceDrop("Jogurt", [shopPrice("spar", 50)], { usualCents: 100 }),
      ]),
    ).toEqual([["spar", "Jogurt", "Ulje"]]);
  });

  it("orders shops with equally many offers by their Croatian names", () => {
    const shops = ["zabac", "spar", "konzum"].map((chain) =>
      shopPrice(chain, 240),
    );

    expect(outline([priceDrop("Kava", shops)]).map(([chain]) => chain)).toEqual(
      ["konzum", "spar", "zabac"],
    );
  });

  it("marks a shop as new when any of its offers is", () => {
    const shops = groupByShop([
      priceDrop("Kava", [shopPrice("lidl", 240)], { isNew: false }),
      priceDrop("Mlijeko", [shopPrice("lidl", 240), shopPrice("spar", 250)]),
      priceDrop("Ulje", [shopPrice("tommy", 240)], { isNew: false }),
    ]);

    expect(shops.map(({ chain, hasNew }) => [chain, hasNew])).toEqual([
      ["lidl", true],
      ["spar", true],
      ["tommy", false],
    ]);
  });
});
