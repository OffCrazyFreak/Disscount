import { queryOptions, useQuery } from "@tanstack/react-query";

import {
  storeDirectoryDtoSchema,
  StoreDirectoryResponse,
  storeDirectoryResponse,
} from "@/lib/api/schemas";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { converted, readPrices } from "@/lib/cijene-api/price-api/read-prices";

async function getStoreDirectory(): Promise<StoreDirectoryResponse> {
  return readPrices(storeDirectoryResponse, {
    priceApi: {
      path: "/v1/stores",
      toOurForm: converted(storeDirectoryDtoSchema, (directory) => ({
        ...directory,
        generatedAt: new Date().toISOString(),
      })),
    },
    ourRoute: { path: "/api/cijene/store-directory" },
  });
}

// Under the "cijene" root so the list persists for offline use like the rest of the public store data.
export function storeDirectoryQueryOptions() {
  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.storeDirectory,
    queryFn: getStoreDirectory,
    // Owner decision 2026-12-07: the store list changes at most daily, so it refreshes once a day.
    staleTime: 24 * 60 * 60 * 1000,
  });
}

export function useStoreDirectory({ enabled = true } = {}) {
  return useQuery({ ...storeDirectoryQueryOptions(), enabled });
}
