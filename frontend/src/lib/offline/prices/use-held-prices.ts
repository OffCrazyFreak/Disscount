"use client";

import { queryOptions, useQuery } from "@tanstack/react-query";

import { readHeld } from "@/lib/offline/prices/files/price-files-store";

/** What this phone keeps; read from its own storage, so it needs no connection. */
export function heldPricesQueryOptions() {
  return queryOptions({
    queryKey: ["offlinePrices"],
    queryFn: async () => (await readHeld()) ?? null,
    networkMode: "always",
    staleTime: 0,
  });
}

export function useHeldPrices() {
  return useQuery(heldPricesQueryOptions());
}
