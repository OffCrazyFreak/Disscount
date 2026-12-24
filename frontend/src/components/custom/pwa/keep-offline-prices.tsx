"use client";

import { useEffect } from "react";
import { useIsRestoring } from "@tanstack/react-query";

import { useOnlineStatus } from "@/hooks/runtime/use-online-status";
import { HAS_PRICE_API } from "@/lib/cijene-api/price-api/read-prices";
import { keepPricesNear } from "@/lib/offline/prices/keep-prices-near";
import { useKeptPlaces } from "@/lib/offline/prices/use-kept-places";
import { whenIdle } from "@/utils/browser/when-idle";

/** Keeps the prices around the person's places on the phone, for shops without signal. */
export default function KeepOfflinePrices() {
  const isRestoring = useIsRestoring();
  const isOnline = useOnlineStatus();
  const places = useKeptPlaces();

  useEffect(() => {
    if (!HAS_PRICE_API || isRestoring || !isOnline || !places) return;

    function keep() {
      if (places && document.visibilityState === "visible") {
        void keepPricesNear(places);
      }
    }

    const cancel = whenIdle(keep);
    // An installed app can stay open for days.
    document.addEventListener("visibilitychange", keep);

    return () => {
      cancel();
      document.removeEventListener("visibilitychange", keep);
    };
  }, [isOnline, isRestoring, places]);

  return null;
}
