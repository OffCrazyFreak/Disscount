import type { DehydratedState } from "@tanstack/react-query";

import type { StorePrice, StorePricesResponse } from "@/lib/cijene-api/schemas";
import type { UserDto } from "@/lib/api/types";
import { getLocationLabel } from "@/utils/format/labels";

type SavedQuery = DehydratedState["queries"][number];

function isProductPrices(query: SavedQuery): boolean {
  const [root, kind, scope] = query.queryKey;

  return root === "cijene" && kind === "prices" && scope === "product";
}

function pinnedPlaceNames(queries: SavedQuery[]): Set<string> {
  const profile = queries.find(
    (query) => query.queryKey[0] === "users" && query.queryKey[1] === "me",
  )?.state.data as UserDto | undefined;

  return new Set(profile?.pinnedPlaces?.map((place) => place.placeName) ?? []);
}

function shelfPrice(row: StorePrice): number {
  return row.special_price ?? row.regular_price ?? Number.POSITIVE_INFINITY;
}

/** The pinned towns' stores, plus each chain's cheapest store so every chain still shows a price offline. */
function slimRows(rows: StorePrice[], towns: Set<string>): StorePrice[] {
  const cheapestByChain = new Map<string, StorePrice>();

  for (const row of rows) {
    const cheapest = cheapestByChain.get(row.chain);
    if (!cheapest || shelfPrice(row) < shelfPrice(cheapest)) {
      cheapestByChain.set(row.chain, row);
    }
  }

  const cheapest = new Set(cheapestByChain.values());

  return rows.filter(
    (row) => cheapest.has(row) || towns.has(getLocationLabel(row.store.city)),
  );
}

// Owner decision 2026-12-07: one product's prices in all 3,827 stores took 1.26 MB of saved data, so only these stay.
export function slimSavedProductPrices(queries: SavedQuery[]): SavedQuery[] {
  const towns = pinnedPlaceNames(queries);

  return queries.map((query) => {
    const data = query.state.data as StorePricesResponse | undefined;
    if (!isProductPrices(query) || !data?.store_prices) return query;

    return {
      ...query,
      state: {
        ...query.state,
        data: { ...data, store_prices: slimRows(data.store_prices, towns) },
        // A partial copy refetches on the next online visit instead of passing as complete for hours.
        isInvalidated: true,
      },
    };
  });
}
