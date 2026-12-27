import type { QueryClient } from "@tanstack/react-query";

import { type StoresByPrice, storesByPriceSchema } from "@/lib/api/schemas";
import { storeDirectoryQueryOptions } from "@/lib/api/store-directory";
import type { IKeptAddress } from "@/lib/cijene-api/price-api/kept-address";
import { toStorePrices } from "@/lib/cijene-api/price-api/price-shapes";
import {
  converted,
  HAS_PRICE_API,
  readPrices,
} from "@/lib/cijene-api/price-api/read-prices";
import { storePlaces } from "@/lib/cijene-api/price-api/store-places";
import {
  type StorePricesResponse,
  storePricesResponseSchema,
} from "@/lib/cijene-api/schemas";
import { buildQueryString } from "@/utils/format/generic";

// A list this new already answered for the stores it does not name, so asking again changes nothing.
const RECENT_LIST_MS = 5 * 60 * 1000;

async function withPlaces(client: QueryClient, answer: StoresByPrice) {
  const storeList = storeDirectoryQueryOptions();
  const { stores } = await client.ensureQueryData(storeList);
  const placeOf = storePlaces(stores);
  const isEveryStoreKnown = answer.prices.every(({ chain, stores: codes }) =>
    codes.every((code) => placeOf(chain, code)),
  );

  if (isEveryStoreKnown) return toStorePrices(answer, placeOf);

  const newerPlaceOf = await client
    .fetchQuery({ ...storeList, staleTime: RECENT_LIST_MS })
    .then((newer) => storePlaces(newer.stores))
    // The known list still places every other store.
    .catch(() => placeOf);

  return toStorePrices(answer, newerPlaceOf);
}

/** One product's price in every store; the places come from the store list the app keeps on the phone. */
export async function getStorePrices(
  client: QueryClient,
  ean: string,
  address: IKeptAddress = {},
): Promise<StorePricesResponse> {
  // Beside the prices, so a first visit does not wait for one after the other; our own route needs no list.
  if (HAS_PRICE_API) void client.prefetchQuery(storeDirectoryQueryOptions());

  return readPrices(storePricesResponseSchema, {
    priceApi: {
      path: `/v1/products/${encodeURIComponent(ean)}/stores?${buildQueryString({ ...address })}`,
      toOurForm: converted(storesByPriceSchema, (answer) =>
        withPlaces(client, answer),
      ),
    },
    ourRoute: { path: `/api/cijene/prices?${buildQueryString({ eans: ean })}` },
  });
}
