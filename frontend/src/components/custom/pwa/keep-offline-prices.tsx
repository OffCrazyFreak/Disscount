"use client";

import { useEffect } from "react";
import { useIsRestoring } from "@tanstack/react-query";

import { useUser } from "@/context/user-context";
import { useOnlineStatus } from "@/hooks/runtime/use-online-status";
import { useFavoriteStoresQuery } from "@/lib/api/favorite-stores/hooks";
import { useStoreDirectory } from "@/lib/api/store-directory";
import { HAS_PRICE_API } from "@/lib/cijene-api/price-api/read-prices";
import { keepPricesNear } from "@/lib/offline/prices/keep-prices-near";
import { whenIdle } from "@/utils/browser/when-idle";

/** Keeps the prices around the person's places on the phone, for shops without signal. */
export default function KeepOfflinePrices() {
  const isRestoring = useIsRestoring();
  const isOnline = useOnlineStatus();
  const { accountUser } = useUser();
  const { data: favorites } = useFavoriteStoresQuery({
    enabled: Boolean(accountUser),
  });
  // The prefetch loads it; reading it here only waits for that.
  const { data: directory } = useStoreDirectory({ enabled: false });

  const stores = directory?.stores;
  const towns = accountUser?.pinnedPlaces
    ?.map(({ placeApiId }) => placeApiId)
    .join("\n");
  const favoriteKeys = favorites?.map(({ storeKey }) => storeKey).join("\n");

  useEffect(() => {
    if (!HAS_PRICE_API || isRestoring || !isOnline || !stores) return;

    function keep() {
      if (document.visibilityState !== "visible") return;

      void keepPricesNear({
        stores: stores!,
        towns: towns?.split("\n").filter(Boolean) ?? [],
        favorites: favoriteKeys?.split("\n").filter(Boolean) ?? [],
      });
    }

    const cancel = whenIdle(keep);
    // An installed app can stay open for days.
    document.addEventListener("visibilitychange", keep);

    return () => {
      cancel();
      document.removeEventListener("visibilitychange", keep);
    };
  }, [isOnline, isRestoring, stores, towns, favoriteKeys]);

  return null;
}
