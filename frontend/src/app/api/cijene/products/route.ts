import { NextRequest } from "next/server";
import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import {
  searchProductsParamsSchema,
  upstreamProductSearchResponseSchema,
} from "@/lib/cijene-api/schemas";
import { searchProducts } from "@/lib/cijene-api/server/search-products";
import { withCijeneRoute } from "@/lib/cijene-api/utils/with-cijene-route";

function parseBooleanParam(value: string | null): boolean | undefined {
  if (value === "true") return true;
  if (value === "false") return false;

  return undefined;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const limit = searchParams.get("limit");
  const page = searchParams.get("page");

  const parsed = searchProductsParamsSchema.safeParse({
    q: searchParams.get("q")?.trim(),
    date: searchParams.get("date") || undefined,
    chains: searchParams.get("chains") || undefined,
    fuzzy: parseBooleanParam(searchParams.get("fuzzy")),
    limit: limit ? parseInt(limit) : undefined,
    sort: searchParams.get("sort") || undefined,
    // Number, not parseInt, so "1.5" or "1junk" fails the schema instead of reading as 1.
    page: page ? Number(page) : undefined,
    city: searchParams.getAll("city"),
    category: searchParams.getAll("category"),
    brand: searchParams.getAll("brand"),
  });

  if (!parsed.success) {
    return proxyProblem("bad_request", request);
  }

  return withCijeneRoute(
    request,
    "products",
    upstreamProductSearchResponseSchema,
    () => searchProducts(parsed.data),
  );
}
