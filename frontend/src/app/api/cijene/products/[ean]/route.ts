import { NextRequest } from "next/server";
import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import {
  getProductParamsSchema,
  upstreamProductResponseSchema,
} from "@/lib/cijene-api/schemas";
import { fetchOwnProduct } from "@/lib/cijene-api/server/backend/own-prices";
import { withCijeneRoute } from "@/lib/cijene-api/utils/with-cijene-route";

export async function GET(
  request: NextRequest,
  context: RouteContext<"/api/cijene/products/[ean]">,
) {
  const { ean } = await context.params;
  const { searchParams } = new URL(request.url);

  const parsed = getProductParamsSchema.safeParse({
    ean: ean.trim(),
    chains: searchParams.get("chains") || undefined,
  });

  if (!parsed.success) {
    return proxyProblem("bad_request", request);
  }

  const { ean: validEan, chains } = parsed.data;

  // Today's prices from our own import; history has its own route, /api/cijene/price-history.
  return withCijeneRoute(
    request,
    "product",
    upstreamProductResponseSchema,
    () => fetchOwnProduct(validEan, chains),
  );
}
