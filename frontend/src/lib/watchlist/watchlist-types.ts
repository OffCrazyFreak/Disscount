import type {
  PriceDropDto,
  WatchedPriceDto,
  WatchlistItemDto,
} from "@/lib/api/types";
import type { ProductResponse } from "@/lib/cijene-api/schemas";

export interface IGroupedWatchlistItems {
  productApiId: string;
  watchlistItems: WatchlistItemDto[];
}

export interface IWatchlistItemWithProduct {
  productApiId: string;
  watchlistItems: WatchlistItemDto[];
  product: ProductResponse | undefined;
  isLoading: boolean;
  error: Error | null;
  /** The product did not load, which is not the same as not being sold */
  hasFailed: boolean;
}

export interface IWatchlistSearchItem extends IWatchlistItemWithProduct {
  productName: string;
  brand: string;
}

export interface IWatchedItem extends IWatchlistSearchItem {
  /** Absent until the first price check after the watch was made, at most 10 minutes during the day. */
  price: WatchedPriceDto | undefined;
  offer: PriceDropDto | undefined;
}

/** What every card of the page needs to know about the prices as a whole. */
export interface IPriceContext {
  pricesLoading: boolean;
  /** False when the prices were never loaded, so a missing one says nothing about its product. */
  hasPrices: boolean;
  hasPinnedStores: boolean;
}
