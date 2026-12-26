import { describe, expect, it } from "vitest";

import { pickShop } from "@/features/watchlist/utils/pick-shop";
import { sortWatchedItems } from "@/features/watchlist/utils/sort-watched-items";
import { splitByShop } from "@/features/watchlist/utils/split-by-shop";
import {
  itemOnOffer,
  priceDrop,
  shopPrice,
  watchedItem,
} from "@/test/fixtures/bell-fixtures";

function names(items: { productName: string }[]) {
  return items.map((item) => item.productName);
}

describe("splitByShop", () => {
  const items = [
    itemOnOffer("Kava", [shopPrice("lidl", 230), shopPrice("konzum", 250)]),
    itemOnOffer("Maslac", [shopPrice("konzum", 220)]),
    itemOnOffer("Mlijeko", [shopPrice("lidl", 240)]),
    watchedItem("Sol"),
  ];

  it("takes the shop's offers out, biggest saving there first, with its own prices", () => {
    const { inShop, others } = splitByShop(items, "konzum");

    expect(
      inShop.map(({ item, shopPrice }) => [
        item.productName,
        shopPrice.avgCents,
      ]),
    ).toEqual([
      ["Maslac", 220],
      ["Kava", 250],
    ]);
    expect(names(others)).toEqual(["Mlijeko", "Sol"]);
  });

  it.each([null, "spar", "constructor"])(
    "leaves everything together for %s",
    (shop) => {
      const { inShop, others } = splitByShop(items, shop);

      expect(inShop).toEqual([]);
      expect(others).toEqual(items);
    },
  );
});

describe("sortWatchedItems", () => {
  it("puts offers first, then the biggest saving, and unknown prices last", () => {
    const priced = (name: string, bestAvgCents: number | null) =>
      watchedItem(name, {
        price: {
          productApiId: name,
          bestAvgCents,
          bestLowestCents: bestAvgCents,
          usualCents: 300,
        },
      });

    expect(
      names(
        sortWatchedItems([
          watchedItem("bez provjere", { price: undefined }),
          priced("rasprodano", null),
          priced("skuplje", 330),
          priced("malo jeftinije", 290),
          itemOnOffer("ponuda 10 %", [shopPrice("lidl", 270)]),
          itemOnOffer("ponuda 30 %", [shopPrice("lidl", 210)]),
        ]),
      ),
    ).toEqual([
      "ponuda 30 %",
      "ponuda 10 %",
      "malo jeftinije",
      "skuplje",
      "bez provjere",
      "rasprodano",
    ]);
  });
});

describe("pickShop", () => {
  const offer = priceDrop("Kava", [
    shopPrice("lidl", 230),
    shopPrice("konzum", 240),
  ]);

  it("keeps the tapped shop although another is cheaper", () => {
    expect(pickShop(offer, "konzum")).toBe("konzum");
  });

  it("falls back to the cheapest shop", () => {
    expect(pickShop(offer, null)).toBe("lidl");
    expect(pickShop(offer, "spar")).toBe("lidl");
  });
});
