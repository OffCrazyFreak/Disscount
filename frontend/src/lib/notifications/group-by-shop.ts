import type { PriceDropDto } from "@/lib/api/types";
import { compareHr } from "@/utils/format/strings";
import { getChainLabel } from "@/utils/format/labels";
import { byDesc, chainComparators } from "@/utils/search/rank";

type ShopPrice = Pick<PriceDropDto["shops"][number], "chain" | "avgCents">;

/** What grouping needs to know, which the bell and the weekly email both have. */
interface IDrop {
  name: string;
  usualCents: number;
  shops: ShopPrice[];
  /** Only the bell tells new ones apart. */
  isNew?: boolean;
}

export interface IShopOffer<T extends IDrop = PriceDropDto> {
  drop: T;
  price: T["shops"][number];
}

export interface IShopOffers<T extends IDrop = PriceDropDto> {
  chain: string;
  /** Biggest saving in this shop first. */
  offers: IShopOffer<T>[];
  hasNew: boolean;
}

/** Percent under the usual price, on the chain's average as the rule itself is judged. */
export function savedPercent(usualCents: number, avgCents: number): number {
  return ((usualCents - avgCents) / usualCents) * 100;
}

const byBiggestSaving = chainComparators<IShopOffer<IDrop>>(
  byDesc(({ drop, price }) => savedPercent(drop.usualCents, price.avgCents)),
  (a, b) => compareHr(a.drop.name, b.drop.name),
);

const byMostOffers = chainComparators<IShopOffers<IDrop>>(
  byDesc((shop) => shop.offers.length),
  (a, b) => compareHr(getChainLabel(a.chain), getChainLabel(b.chain)),
);

/** A product on offer in two shops is under both; the shop with the most offers comes first. */
export function groupByShop<T extends IDrop>(
  priceDrops: T[],
): IShopOffers<T>[] {
  const shops = new Map<string, IShopOffers<T>>();

  for (const drop of priceDrops) {
    for (const price of drop.shops) {
      const shop = shops.get(price.chain) ?? {
        chain: price.chain,
        offers: [],
        hasNew: false,
      };

      shop.offers.push({ drop, price });
      shop.hasNew ||= drop.isNew ?? false;
      shops.set(price.chain, shop);
    }
  }

  for (const shop of shops.values()) shop.offers.sort(byBiggestSaving);

  return [...shops.values()].sort(byMostOffers);
}
