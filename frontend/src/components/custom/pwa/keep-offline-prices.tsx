"use client";

import { useEffect } from "react";
import { useIsRestoring, useQueryClient } from "@tanstack/react-query";

import { useOnlineStatus } from "@/hooks/runtime/use-online-status";
import { HAS_PRICE_API } from "@/lib/cijene-api/price-api/read-prices";
import { keepPricesNear } from "@/lib/offline/prices/keep-prices-near";
import { heldPricesQueryOptions } from "@/lib/offline/prices/use-held-prices";
import { useKeptPlaces } from "@/lib/offline/prices/use-kept-places";
import { whenIdle } from "@/utils/browser/when-idle";

/** Keeps the prices around the person's places on the phone, for shops without signal. */
export default function KeepOfflinePrices() {
  const isRestoring = useIsRestoring();
  const isOnline = useOnlineStatus();
  const places = useKeptPlaces();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!HAS_PRICE_API || isRestoring || !isOnline || !places) return;

    function keep() {
      if (places && document.visibilityState === "visible") {
        // Settings may be open and waiting for the first download.
        void keepPricesNear(places).then(() =>
          queryClient.invalidateQueries(heldPricesQueryOptions()),
        );
      }
    }

    const cancel = whenIdle(keep);
    // An installed app can stay open for days.
    document.addEventListener("visibilitychange", keep);

    return () => {
      cancel();
      document.removeEventListener("visibilitychange", keep);
    };
  }, [isOnline, isRestoring, places, queryClient]);

  return null;
}
