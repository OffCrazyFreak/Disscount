import { NextRequest } from "next/server";
import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import { cijeneApiV1Client } from "@/lib/cijene-api/client";
import {
  getProductParamsSchema,
  upstreamProductResponseSchema,
} from "@/lib/cijene-api/schemas";
import { fetchOwnProduct } from "@/lib/cijene-api/server/own-prices";
import { withCijeneRoute } from "@/lib/cijene-api/utils/with-cijene-route";
import { buildQueryString } from "@/utils/format/generic";

export async function GET(
  request: NextRequest,
  context: RouteContext<"/api/cijene/products/[ean]">,
) {
  const { ean } = await context.params;
  const { searchParams } = new URL(request.url);

  const parsed = getProductParamsSchema.safeParse({
    ean: ean.trim(),
    date: searchParams.get("date") || undefined,
    chains: searchParams.get("chains") || undefined,
  });

  if (!parsed.success) {
    return proxyProblem("bad_request", request);
  }

  const { ean: validEan, ...filters } = parsed.data;
  const queryString = buildQueryString(filters);

  // Today's prices come from our own import; a past date is price history, still cijene.dev's (plan #774, step 4).
  return withCijeneRoute(
    request,
    "product",
    upstreamProductResponseSchema,
    () =>
      filters.date
        ? cijeneApiV1Client.get(
            `/products/${encodeURIComponent(validEan)}?${queryString}`,
          )
        : fetchOwnProduct(validEan, filters.chains),
  );
}
