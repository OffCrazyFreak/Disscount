import { NextRequest } from "next/server";

import { basketPlanRequestSchema, basketPlanSchema } from "@/lib/api/schemas";
import { fetchOwnBasketPlan } from "@/lib/cijene-api/server/backend/own-prices";
import { withPositionRoute } from "@/lib/cijene-api/utils/with-position-route";

/** Where a whole list costs least near a position; the position comes in the body and is never logged or stored. */
export async function POST(request: NextRequest) {
  return withPositionRoute(
    request,
    "basket plan",
    basketPlanRequestSchema,
    basketPlanSchema,
    fetchOwnBasketPlan,
  );
}
