import type { ShopPriceDto } from "@/lib/api/types";
import { savedPercent } from "@/lib/notifications/group-by-shop";
import type { IWatchedItem } from "@/lib/watchlist/watchlist-types";
import { byDesc } from "@/utils/search/rank";

export interface IShopItem {
  item: IWatchedItem;
  shopPrice: ShopPriceDto;
}

export interface ISplitItems {
  /** On offer in the shop, biggest saving there first. */
  inShop: IShopItem[];
  others: IWatchedItem[];
}

/** No shop, or one with nothing on offer any more, leaves every item in `others`. */
export function splitByShop(
  items: IWatchedItem[],
  shop: string | null,
): ISplitItems {
  const inShop: IShopItem[] = [];
  const others: IWatchedItem[] = [];

  for (const item of items) {
    const shopPrice = item.offer?.shops.find(({ chain }) => chain === shop);

    if (shopPrice) inShop.push({ item, shopPrice });
    else others.push(item);
  }

  inShop.sort(
    byDesc(({ item, shopPrice }) =>
      savedPercent(item.offer!.usualCents, shopPrice.avgCents),
    ),
  );

  return { inShop, others };
}
