import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import {
  type IOnlineRead,
  useIsStuck,
} from "@/lib/cijene-api/nearby/use-is-stuck";
import {
  NEARBY_PRICES_KEY,
  usePriceDay,
  STALE_MS,
} from "@/lib/cijene-api/nearby/use-nearby";
import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";
import type { ProductSort } from "@/lib/cijene-api/schemas";
import { canBeBarcodeLookup } from "@/lib/cijene-api/utils/can-be-barcode-lookup";
import { askNearbySearch } from "@/lib/offline/prices/lookup/ask-nearby";
import { isTooOld } from "@/lib/offline/prices/lookup/is-too-old";
import {
  type ISearchFilter,
  SHOWN_MATCHES,
} from "@/lib/offline/prices/lookup/search-nearby";
import { searchWords } from "@/lib/offline/prices/lookup/search-words";
import { useHeldPrices } from "@/lib/offline/prices/use-held-prices";
import { isNetworkFailure } from "@/lib/offline/writes/is-network-failure";
import usePlaceStores from "@/features/products/hooks/filters/use-place-stores";
import { nearbySearchItems } from "@/features/products/utils/prices/nearby-search-items";
import type { IProductListItem } from "@/features/products/typings/product-list-price-types";
import { getNewestPriceDate } from "@/utils/price/product-price-utils";

interface INearbySearchOptions {
  allowedChains: string[] | null;
  selectedBrands: string[];
  selectedCategories: string[];
  selectedLocations: string[];
  selectedSourceCities: string[];
  sort: ProductSort;
}

interface ISearchRead extends IOnlineRead {
  /** No online answer for this very search is at hand */
  isMissing: boolean;
}

interface INearbySearch {
  /** Null while the online search answers, or cannot be stood in for */
  items: IProductListItem[] | null;
  /** More matches were cut off */
  isCapped: boolean;
  day: string | null;
  isLooking: boolean;
  /** The search on this phone failed, which is not the same as finding nothing */
  error: Error | null;
}

function newestDay(items: IProductListItem[]): string | null {
  return items.reduce<string | null>((newest, { product }) => {
    const day = getNewestPriceDate(product);

    return day && (newest === null || day > newest) ? day : newest;
  }, null);
}

function lowerCased(chains: string[] | null): string[] | null {
  return chains?.map((chain) => chain.toLowerCase()) ?? null;
}

// The files know no categories, a barcode has its own lookup, and one letter would match nearly everything.
function canSearchOnPhone(
  q: string,
  words: string[],
  categories: string[],
  stores: string[] | null,
): boolean {
  return (
    words.some((word) => word.length > 1) &&
    categories.length === 0 &&
    !canBeBarcodeLookup({ q }) &&
    // Without the store list or the places' cities nothing says which stores are in them.
    stores?.length !== 0
  );
}

// Finding nothing on the phone says nothing while the server may still answer, or answered with an error.
function canStandIn(
  found: INearbyProduct[] | undefined,
  { fetchStatus, error }: IOnlineRead,
): found is INearbyProduct[] {
  if (!found) return false;

  return (
    found.length > 0 || fetchStatus === "paused" || isNetworkFailure(error)
  );
}

function dayOf(
  items: IProductListItem[] | null,
  heldDay: string | undefined,
): string | null {
  if (!items) return null;

  return newestDay(items) ?? heldDay ?? null;
}

function useMissingRead(
  search: ISearchRead,
  location?: IOnlineRead & { partial?: boolean },
) {
  const place = search.isMissing ? undefined : location;
  const read = place ?? search;
  const isMissing = search.isMissing || Boolean(place);
  const isStuck = useIsStuck([read]) || Boolean(place?.partial);
  return { read, shouldLook: isMissing && isStuck };
}

/** Searches the names kept on this phone while the online search cannot answer. */
export default function useNearbySearch(
  q: string,
  options: INearbySearchOptions,
  search: ISearchRead,
  location?: IOnlineRead & { partial?: boolean },
): INearbySearch {
  const {
    allowedChains,
    selectedBrands,
    selectedCategories,
    selectedLocations,
    selectedSourceCities,
    sort,
  } = options;
  const { read, shouldLook } = useMissingRead(search, location);
  const { data: held, isPending: isHeldPending } = useHeldPrices();
  const words = useMemo(() => searchWords(q), [q]);
  const stores = usePlaceStores(selectedLocations, selectedSourceCities);
  const filter: ISearchFilter = {
    brands: selectedBrands,
    chains: lowerCased(allowedChains),
    stores,
    sort,
  };
  const canSearch = canSearchOnPhone(q, words, selectedCategories, stores);
  const isNeeded = Boolean(held && !isTooOld(held)) && canSearch && shouldLook;
  const priceDay = usePriceDay(isNeeded);
  const { data, isPending, error } = useQuery({
    queryKey: [
      ...NEARBY_PRICES_KEY,
      "search",
      priceDay,
      held?.day,
      held?.prices,
      words,
      filter,
    ],
    queryFn: () => askNearbySearch(words, filter),
    enabled: isNeeded,
    networkMode: "always",
    staleTime: STALE_MS,
    retry: false,
  });
  const found = isNeeded && canStandIn(data, read) ? data : null;
  const isPlaced = stores !== null;
  const isFiltered = allowedChains !== null || isPlaced;

  const items = useMemo(
    () => found && nearbySearchItems(found, { isFiltered, isPlaced }),
    [found, isFiltered, isPlaced],
  );

  return {
    error: isNeeded ? error : null,
    items,
    isCapped: items?.length === SHOWN_MATCHES,
    day: dayOf(items, held?.day),
    isLooking:
      shouldLook && canSearch && (isHeldPending || (isNeeded && isPending)),
  };
}
