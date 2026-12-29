import { queryOptions, useQuery } from "@tanstack/react-query";

import {
  storeDirectoryDtoSchema,
  StoreDirectoryResponse,
  storeDirectoryResponse,
} from "@/lib/api/schemas";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { converted, readPrices } from "@/lib/cijene-api/price-api/read-prices";
import { buildQueryString } from "@/utils/format/generic";

async function getStoreDirectory(
  importVersion?: string,
): Promise<StoreDirectoryResponse> {
  return readPrices(storeDirectoryResponse, {
    priceApi: {
      // Every cache on the way keeps the plain address, so only a new one reaches a list with today's stores.
      path: importVersion
        ? `/v1/stores?${buildQueryString({ v: importVersion })}`
        : "/v1/stores",
      toOurForm: converted(storeDirectoryDtoSchema, ({ stores, dguDate }) => ({
        stores,
        dguDate,
        generatedAt: new Date().toISOString(),
      })),
    },
    ourRoute: { path: "/api/cijene/store-directory" },
  });
}

// Under the "cijene" root so the list persists for offline use like the rest of the public store data.
/** The import version asks past saved copies, for a price that names a store the kept list does not have. */
export function storeDirectoryQueryOptions(importVersion?: string) {
  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.storeDirectory,
    queryFn: () => getStoreDirectory(importVersion),
    // Owner decision 2026-12-07: the store list changes at most daily, so it refreshes once a day.
    staleTime: 24 * 60 * 60 * 1000,
  });
}

export function useStoreDirectory({ enabled = true } = {}) {
  return useQuery({ ...storeDirectoryQueryOptions(), enabled });
}
