import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { isAxiosError } from "axios";

import {
  basketPlanSchema,
  type BasketPlan,
  type BasketPlanRequest,
} from "@/lib/api/schemas";
import cijeneRouteClient from "@/lib/cijene-api/route-client";

// Null when none of the list's products is known yet, which the screen shows as no store nearby.
async function getBasketPlan(
  request: BasketPlanRequest,
): Promise<BasketPlan | null> {
  try {
    const response = await cijeneRouteClient.post(
      "/api/cijene/basket-plans",
      request,
    );

    return basketPlanSchema.parse(response.data);
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  }
}

/** Its root is not in the persisted list on purpose: the answer reveals where the shopper is (#870). */
export function useBasketPlan(request: BasketPlanRequest | null) {
  return useQuery({
    queryKey: ["basketPlans", request],
    queryFn: () => getBasketPlan(request as BasketPlanRequest),
    enabled: request !== null,
    // A new distance keeps the old shops on screen until the new answer lands.
    placeholderData: keepPreviousData,
    staleTime: 5 * 60 * 1000,
  });
}
