import { NextRequest } from "next/server";
import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import {
  productSearchFacetsSchema,
  searchFacetsParamsSchema,
} from "@/lib/cijene-api/schemas";
import { fetchOwnSearchFacets } from "@/lib/cijene-api/server/backend/own-prices";
import { withCijeneRoute } from "@/lib/cijene-api/utils/with-cijene-route";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const parsed = searchFacetsParamsSchema.safeParse({
    q: searchParams.get("q")?.trim(),
    chains: searchParams.get("chains") || undefined,
    category: searchParams.getAll("category"),
    brand: searchParams.getAll("brand"),
    locale: searchParams.get("locale"),
  });

  if (!parsed.success) {
    return proxyProblem("bad_request", request);
  }

  return withCijeneRoute(
    request,
    "search facets",
    productSearchFacetsSchema,
    () => fetchOwnSearchFacets(parsed.data),
  );
}
