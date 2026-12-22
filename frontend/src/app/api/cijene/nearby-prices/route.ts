import { NextRequest } from "next/server";

import { nearbyOffersRequestSchema } from "@/lib/api/schemas";
import { upstreamStorePricesResponseSchema } from "@/lib/cijene-api/schemas";
import { fetchOwnNearbyStorePrices } from "@/lib/cijene-api/server/own-prices";
import { withPositionRoute } from "@/lib/cijene-api/utils/with-position-route";

/** Store prices within a radius; the position comes in the body, so it stays out of URLs and access logs. */
export async function POST(request: NextRequest) {
  return withPositionRoute(
    request,
    "nearby prices",
    nearbyOffersRequestSchema,
    upstreamStorePricesResponseSchema,
    fetchOwnNearbyStorePrices,
  );
}
