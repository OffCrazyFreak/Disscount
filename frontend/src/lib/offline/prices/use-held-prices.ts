"use client";

import { queryOptions, useQuery } from "@tanstack/react-query";

import { readHeld } from "@/lib/offline/prices/files/price-files-store";
import reportLookupFailure from "@/lib/offline/prices/lookup/report-lookup-failure";

/** What this phone keeps; read from its own storage, so it needs no connection. */
export function heldPricesQueryOptions() {
  return queryOptions({
    queryKey: ["offlinePrices"],
    queryFn: async () => {
      try {
        return (await readHeld()) ?? null;
      } catch (error) {
        reportLookupFailure(String(error));

        return null;
      }
    },
    networkMode: "always",
    staleTime: 0,
  });
}

export function useHeldPrices() {
  return useQuery(heldPricesQueryOptions());
}
