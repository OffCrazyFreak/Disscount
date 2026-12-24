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

/** The product from the files on this phone, null when no nearby store sells it. */
export async function nearbyProduct(
  client: Client,
  ean: string,
): Promise<ProductResponse | null> {
  const [found] = await askNearby([decodeProductId(ean)]);

  if (!found) return null;

  return toNearbyProduct(
    found,
    client.getQueryData<ProductResponse>(CIJENE_QUERY_KEYS.productByEan(ean)),
  );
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

  return answer.store_prices.length > 0 ? answer : null;
}
