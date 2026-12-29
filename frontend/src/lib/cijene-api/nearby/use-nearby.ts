import { priceDay } from "@/lib/offline/prices/lookup/is-too-old";
import { useState } from "react";
import { useCurrentMinute } from "@/hooks/runtime/use-current-minute";
import { useQuery } from "@tanstack/react-query";

import {
  type IOnlineRead,
  useIsStuck,
} from "@/lib/cijene-api/nearby/use-is-stuck";
import { askNearby } from "@/lib/offline/prices/lookup/ask-nearby";
import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";
import { useHeldPrices } from "@/lib/offline/prices/use-held-prices";
import { canonicalProductId, decodeProductId } from "@/utils/links/product-id";

export const NEARBY_PRICES_KEY = ["nearbyPrices"] as const;

// The files change once a day.
export const STALE_MS = 5 * 60 * 1000;

// A chain can expire while a tab stays open. Refresh the lookup key at the UTC date boundary.
export function usePriceDay(enabled: boolean) {
  const [opened] = useState(() => new Date());
  const minute = useCurrentMinute({ enabled });
  return priceDay(minute ?? opened);
}

function fileKey(ean: string): string {
  return canonicalProductId(decodeProductId(ean));
}

export interface IDatedRead extends IOnlineRead {
  /** The newest day of the online prices at hand, null without any */
  day: string | null;
  dataUpdatedAt: number;
}

interface INearbyAnswers {
  /** Undefined while the online answers do */
  found: INearbyProduct[] | undefined;
  /** The phone is still looking, so nothing is known to be missing yet */
  isLooking: boolean;
}

/** Apart from the online answers, which every screen and the saved copy take as covering all stores. */
export function useNearby(eans: string[], reads: IDatedRead[]): INearbyAnswers {
  const isStuck = useIsStuck(reads);
  const { data: held, isPending: isHeldPending } = useHeldPrices();
  // An answer older than files downloaded before it came from the service worker's saved copy, not from the internet.
  const isBehind = reads.some(
    ({ day, fetchStatus, dataUpdatedAt }) =>
      fetchStatus === "idle" &&
      held &&
      day !== null &&
      day < held.day &&
      dataUpdatedAt > held.heldSince,
  );
  const isNeeded = Boolean(held) && eans.length > 0 && (isStuck || isBehind);
  const keys = eans.map(fileKey);
  const day = usePriceDay(isNeeded);
  const { data, isPending } = useQuery({
    // Outside the roots that are saved, since the files already are.
    queryKey: [...NEARBY_PRICES_KEY, day, held?.day, held?.prices, keys],
    queryFn: () => askNearby(keys),
    enabled: isNeeded,
    networkMode: "always",
    staleTime: STALE_MS,
    retry: false,
  });

  return {
    found: isNeeded ? data : undefined,
    isLooking:
      isStuck && eans.length > 0 && (isHeldPending || (isNeeded && isPending)),
  };
}

export function nearbyOf(
  found: INearbyProduct[] | undefined,
  ean: string,
): INearbyProduct | undefined {
  return found?.find(({ askedKey }) => askedKey === fileKey(ean));
}
