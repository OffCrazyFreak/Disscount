import {
  WatchType,
  type ExpiringCardDto,
  type PriceDropDto,
  type ShopPriceDto,
  type ShownNews,
} from "@/lib/api/types";
import type { IWatchedItem } from "@/lib/watchlist/watchlist-types";

export function shopPrice(
  chain: string,
  avgCents: number,
  lowestCents = avgCents,
): ShopPriceDto {
  return { chain, avgCents, lowestCents, isSale: false };
}

/** Usually 3.00, new, and watched under its own name as the barcode. */
export function priceDrop(
  name: string,
  shops: ShopPriceDto[],
  overrides: Partial<PriceDropDto> = {},
): PriceDropDto {
  return {
    id: `offer-${name}`,
    productApiIds: [name],
    name,
    sizeAmount: 0.25,
    sizeUnit: "kg",
    usualCents: 300,
    shops,
    isNew: true,
    newsAt: "2026-12-24T08:00:00",
    ...overrides,
  };
}

/** A gift card in its last week, new. */
export function expiringCard(
  cardName: string,
  expiresOn: string,
  overrides: Partial<ExpiringCardDto> = {},
): ExpiringCardDto {
  return {
    id: `notice-${cardName}`,
    cardId: `card-${cardName}`,
    cardName,
    cardType: "gift",
    chainCode: "dm",
    storeName: "dm",
    expiresOn,
    isNew: true,
    newsAt: "2026-12-24T00:05:00",
    ...overrides,
  };
}

/** What the app sends once the offer or card was on screen. */
export function shownNews({
  id,
  newsAt,
}: PriceDropDto | ExpiringCardDto): ShownNews {
  return { id, newsAt: newsAt! };
}

/** A watched product usually at 3.00, with a 10% rule. */
export function watchedItem(
  name: string,
  overrides: Partial<IWatchedItem> = {},
): IWatchedItem {
  return {
    productApiId: name,
    watchlistItems: [
      {
        id: `watch-${name}`,
        userId: "user-1",
        productApiId: name,
        watchType: WatchType.percentage,
        thresholdValue: 10,
        createdAt: "2026-12-01T09:00:00",
        updatedAt: null,
      },
    ],
    product: {
      ean: name,
      brand: null,
      name,
      quantity: null,
      unit: null,
      aisle_id: null,
      chains: [],
    },
    productName: name,
    brand: "",
    price: {
      productApiId: name,
      bestAvgCents: 300,
      bestLowestCents: 300,
      usualCents: 300,
    },
    offer: undefined,
    isLoading: false,
    error: null,
    hasFailed: false,
    ...overrides,
  };
}

/** The same product on offer, its best price that of the first shop. */
export function itemOnOffer(name: string, shops: ShopPriceDto[]): IWatchedItem {
  return watchedItem(name, {
    offer: priceDrop(name, shops),
    price: {
      productApiId: name,
      bestAvgCents: shops[0].avgCents,
      bestLowestCents: shops[0].lowestCents,
      usualCents: 300,
    },
  });
}
