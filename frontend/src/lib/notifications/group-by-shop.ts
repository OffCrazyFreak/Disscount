import type { PriceDropDto, ShopPriceDto } from "@/lib/api/types";
import { compareHr } from "@/utils/format/strings";
import { getChainLabel } from "@/utils/format/labels";
import { byDesc, chainComparators } from "@/utils/search/rank";

export interface IShopOffer {
  drop: PriceDropDto;
  price: ShopPriceDto;
}

export interface IShopOffers {
  chain: string;
  /** Biggest saving in this shop first. */
  offers: IShopOffer[];
  hasNew: boolean;
}

/** Percent under the usual price, on the chain's average as the rule itself is judged. */
export function savedPercent(usualCents: number, avgCents: number): number {
  return ((usualCents - avgCents) / usualCents) * 100;
}

const byBiggestSaving = chainComparators<IShopOffer>(
  byDesc(({ drop, price }) => savedPercent(drop.usualCents, price.avgCents)),
  (a, b) => compareHr(a.drop.name, b.drop.name),
);

const byMostOffers = chainComparators<IShopOffers>(
  byDesc((shop) => shop.offers.length),
  (a, b) => compareHr(getChainLabel(a.chain), getChainLabel(b.chain)),
);

/** A product on offer in two shops is under both; the shop with the most offers comes first. */
export function groupByShop(priceDrops: PriceDropDto[]): IShopOffers[] {
  const shops = new Map<string, IShopOffers>();

  for (const drop of priceDrops) {
    for (const price of drop.shops) {
      const shop = shops.get(price.chain) ?? {
        chain: price.chain,
        offers: [],
        hasNew: false,
      };

      shop.offers.push({ drop, price });
      shop.hasNew ||= drop.isNew;
      shops.set(price.chain, shop);
    }
  }

  for (const shop of shops.values()) shop.offers.sort(byBiggestSaving);

  return [...shops.values()].sort(byMostOffers);
}
