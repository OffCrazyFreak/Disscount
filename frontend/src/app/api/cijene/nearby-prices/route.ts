import { NextRequest } from "next/server";

import { nearbyOffersRequestSchema } from "@/lib/api/schemas";
import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import { storePricesResponseSchema } from "@/lib/cijene-api/schemas";
import { fetchOwnNearbyStorePrices } from "@/lib/cijene-api/server/own-prices";
import { withCijeneRoute } from "@/lib/cijene-api/utils/with-cijene-route";

// About 100 m, the precision the owner allowed to leave the device (#870); never logged or stored.
function roundPosition(degrees: number) {
  return Math.round(degrees * 1000) / 1000;
}

/** Store prices within a radius; the position comes in the body, so it stays out of URLs and access logs. */
export async function POST(request: NextRequest) {
  const parsed = nearbyOffersRequestSchema.safeParse(
    await request.json().catch(() => null),
  );

  if (!parsed.success) {
    return proxyProblem("bad_request", request);
  }

  const { lat, lon, ...rest } = parsed.data;

  return withCijeneRoute(
    request,
    "nearby prices",
    storePricesResponseSchema,
    async () => ({
      data: await fetchOwnNearbyStorePrices({
        ...rest,
        lat: roundPosition(lat),
        lon: roundPosition(lon),
      }),
    }),
  );
}
