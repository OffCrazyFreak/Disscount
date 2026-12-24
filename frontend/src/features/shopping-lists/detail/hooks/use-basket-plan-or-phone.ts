import { useMemo } from "react";

import { planFromPhone } from "@/features/shopping-lists/detail/utils/stores/nearby-basket-plan";
import { useBasketPlan } from "@/lib/api/basket-plans";
import type { BasketPlanRequest } from "@/lib/api/schemas";
import { useStoreDirectory } from "@/lib/api/store-directory";
import { useNearby } from "@/lib/cijene-api/nearby/use-nearby";
import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";

function newestDay(found: INearbyProduct[]): string | null {
  const days = found.flatMap(({ prices }) => prices.map(({ date }) => date));

  return days.sort().at(-1) ?? null;
}

/** The stores near the shopper, ranked from the prices on this phone while the server cannot answer. */
export function useBasketPlanOrPhone(request: BasketPlanRequest | null) {
  const online = useBasketPlan(request);
  const { data: directory } = useStoreDirectory({ enabled: false });
  const { found, isLooking } = useNearby(
    request?.items.map(({ key }) => key) ?? [],
    [{ ...online, day: null }],
  );

  const fromPhone = useMemo(() => {
    if (!request || !found || !directory) return null;

    const plan = planFromPhone(request, found, directory.stores);

    // None kept near here says nothing about which stores there are.
    return plan.stores.length > 0 ? plan : null;
  }, [request, found, directory]);

  // The last answer for another distance or list stands in only while its own is on the way.
  const isAnswered = online.data !== undefined && !online.isPlaceholderData;

  if (isAnswered) return { ...online, isLooking: false, phoneDay: null };

  if (fromPhone) {
    return {
      ...online,
      data: fromPhone,
      isPending: false,
      isError: false,
      isPlaceholderData: false,
      isLooking: false,
      phoneDay: newestDay(found ?? []),
    };
  }

  if (online.isPaused) {
    return {
      ...online,
      data: undefined,
      isPending: true,
      isPlaceholderData: false,
      isLooking,
      phoneDay: null,
    };
  }

  return { ...online, isLooking, phoneDay: null };
}
