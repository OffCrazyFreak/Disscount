"use client";

import { useMemo } from "react";

import { useUser } from "@/context/user-context";
import { useFavoriteStoresQuery } from "@/lib/api/favorite-stores/hooks";
import { useStoreDirectory } from "@/lib/api/store-directory";
import type { IKeptPlaces } from "@/lib/offline/prices/keep-prices-near";

/** The places whose prices this phone keeps, null until the store list is known. */
export function useKeptPlaces(): IKeptPlaces | null {
  const { accountUser } = useUser();
  const { data: favorites } = useFavoriteStoresQuery({
    enabled: Boolean(accountUser),
  });
  // The prefetch loads it; reading it here only waits for that.
  const { data: directory } = useStoreDirectory({ enabled: false });

  const stores = directory?.stores;
  const pinnedPlaces = accountUser?.pinnedPlaces;

  return useMemo(
    () =>
      stores
        ? {
            stores,
            towns: pinnedPlaces?.map(({ placeApiId }) => placeApiId) ?? [],
            favorites: favorites?.map(({ storeKey }) => storeKey) ?? [],
          }
        : null,
    [stores, pinnedPlaces, favorites],
  );
}
