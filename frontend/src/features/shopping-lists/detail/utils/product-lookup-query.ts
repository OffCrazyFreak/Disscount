import { queryOptions } from "@tanstack/react-query";

import cijeneService, { productStaleTime } from "@/lib/cijene-api";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { rebuildForRead } from "@/lib/cijene-api/price-rebuild";
import { isProductNotFound } from "@/features/shopping-lists/detail/utils/item-price-state";

function isNotKnownMissing(query: { state: { error: unknown } }) {
  return !isProductNotFound(query.state.error);
}

/** Both observers share these options, since TanStack refetches through whichever allows it. */
export function productLookupQuery(ean: string) {
  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.productByEan(ean),
    queryFn: ({ client }) =>
      cijeneService.getProductByEan({ ean }, rebuildForRead(client)),
    staleTime: productStaleTime,
    // The app default of one retry, minus a 404, which asking again cannot change.
    retry: (failureCount, error) =>
      !isProductNotFound(error) && failureCount < 1,
    retryOnMount: false,
    refetchOnWindowFocus: isNotKnownMissing,
    refetchOnReconnect: isNotKnownMissing,
  });
}
