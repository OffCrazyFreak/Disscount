import type { QueryFunctionContext } from "@tanstack/react-query";

import type { StoreDirectoryResponse } from "@/lib/api/schemas";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import {
  toNearbyProduct,
  toNearbyStorePrices,
} from "@/lib/cijene-api/nearby/nearby-shapes";
import type {
  GetPricesParams,
  ProductResponse,
  StorePricesResponse,
} from "@/lib/cijene-api/schemas";
import { askNearby } from "@/lib/offline/prices/lookup/ask-nearby";
import { decodeProductId } from "@/utils/links/product-id";

type Client = QueryFunctionContext["client"];

// Saved online prices cover every store, so nearby ones replace them only when they are from a later day.
function isNewer(
  nearby: { price_date: string }[],
  saved: { price_date: string }[] | undefined,
): boolean {
  function newest(prices: { price_date: string }[]) {
    return (
      prices
        .map(({ price_date }) => price_date)
        .sort()
        .at(-1) ?? ""
    );
  }

  return !saved || newest(nearby) > newest(saved);
}

/** The product from the files on this phone, null when no nearby store sells it. */
export async function nearbyProduct(
  client: Client,
  ean: string,
): Promise<ProductResponse | null> {
  const [found] = await askNearby([decodeProductId(ean)]);

  if (!found) return null;

  const saved = client.getQueryData<ProductResponse>(
    CIJENE_QUERY_KEYS.productByEan(ean),
  );
  const nearby = toNearbyProduct(found, saved);

  return isNewer(nearby.chains, saved?.nearby ? undefined : saved?.chains)
    ? nearby
    : null;
}

/** Store prices from the files on this phone, null when they have none or the store list was never saved. */
export async function nearbyStorePrices(
  client: Client,
  { eans, chains, city }: GetPricesParams,
): Promise<StorePricesResponse | null> {
  // No screen asks these together offline.
  if (chains || city) return null;

  const directory = client.getQueryData<StoreDirectoryResponse>(
    CIJENE_QUERY_KEYS.storeDirectory,
  );
  if (!directory) return null;

  const answer = toNearbyStorePrices(
    await askNearby(eans.split(",").map(decodeProductId)),
    directory.stores,
  );

  const saved = client.getQueryData<StorePricesResponse>(
    CIJENE_QUERY_KEYS.productStorePrices({ eans }),
  );

  return answer.store_prices.length > 0 &&
    isNewer(
      answer.store_prices,
      saved?.nearby ? undefined : saved?.store_prices,
    )
    ? answer
    : null;
}
