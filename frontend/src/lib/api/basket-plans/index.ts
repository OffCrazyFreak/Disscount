import { hashKey, keepPreviousData, useQuery } from "@tanstack/react-query";
import { isAxiosError } from "axios";

import {
  basketPlanSchema,
  type BasketPlan,
  type BasketPlanRequest,
} from "@/lib/api/schemas";
import { readPrices } from "@/lib/cijene-api/price-api/read-prices";

// Null when none of the list's products is known yet, which the screen shows as no store nearby.
async function getBasketPlan(
  request: BasketPlanRequest,
): Promise<BasketPlan | null> {
  try {
    return await readPrices(basketPlanSchema, {
      priceApi: { path: "/v1/basket-plans", body: request },
      ourRoute: { path: "/api/cijene/basket-plans", body: request },
    });
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  }
}

/** Its root is not in the persisted list on purpose: the answer reveals where the shopper is (#870). */
export function useBasketPlan(request: BasketPlanRequest | null) {
  return useQuery({
    queryKey: ["basketPlans", request] as const,
    queryFn: () => getBasketPlan(request as BasketPlanRequest),
    enabled: request !== null,
    // A new distance keeps the old shops on screen until the new answer lands.
    placeholderData: (data, previous) => {
      const earlier = previous?.queryKey[1];
      if (
        !earlier ||
        !request ||
        hashKey(earlier.items) !== hashKey(request.items)
      )
        return undefined;
      return keepPreviousData(data);
    },
    staleTime: 5 * 60 * 1000,
  });
}
