import { useMemo } from "react";

import { planFromPhone } from "@/features/shopping-lists/detail/utils/stores/nearby-basket-plan";
import { useBasketPlan } from "@/lib/api/basket-plans";
import type { BasketPlanRequest } from "@/lib/api/schemas";
import { useStoreDirectory } from "@/lib/api/store-directory";
import { useNearby } from "@/lib/cijene-api/nearby/use-nearby";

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

  // The last answer for another distance or list stands in only until this phone has one for this.
  const isAnswered = online.data !== undefined && !online.isPlaceholderData;

  if (isAnswered || !fromPhone) return { ...online, isLooking };

  return {
    ...online,
    data: fromPhone,
    isPending: false,
    isError: false,
    isPlaceholderData: false,
    isLooking: false,
  };
}
