import { z } from "zod";
import { cijeneApiV1Client } from "@/lib/cijene-api/client";
import {
  SearchProductsParams,
  UpstreamProductResponse,
  upstreamProductSearchResponseSchema,
} from "@/lib/cijene-api/schemas";
import { UPSTREAM_DEFAULT_SEARCH_LIMIT } from "@/constants/products";
import { buildQueryString } from "@/utils/format/generic";

/** Fuzzy promotes short unrelated rows, so exact comes first: https://github.com/senko/cijene-api/issues/65 */
const FUZZY_FALLBACK_THRESHOLD = 10;

/** Upstream matches on trigrams, which shorter queries cannot produce. */
const MIN_FUZZY_QUERY_LENGTH = 3;

const searchResultCountSchema = z.object({ products: z.array(z.unknown()) });

function fetchProducts(params: SearchProductsParams) {
  const hosted = { ...params };
  delete hosted.city;
  return cijeneApiV1Client.get(`/products?${buildQueryString(hosted)}`);
}

function countProducts(data: unknown): number | null {
  const parsed = searchResultCountSchema.safeParse(data);

  return parsed.success ? parsed.data.products.length : null;
}

function hasExplicitSearchMode(params: SearchProductsParams): boolean {
  return params.fuzzy !== undefined;
}

function canFuzzyMatch(query: string): boolean {
  return query.trim().length >= MIN_FUZZY_QUERY_LENGTH;
}

function mergeByEan(
  exact: UpstreamProductResponse[],
  fuzzy: UpstreamProductResponse[],
  limit: number,
): UpstreamProductResponse[] {
  const seen = new Set(exact.map((product) => product.ean));
  const merged = [...exact];

  for (const product of fuzzy) {
    if (seen.has(product.ean)) continue;

    seen.add(product.ean);
    merged.push(product);
  }

  return merged.slice(0, limit);
}

/** Fuzzy only tops up a nearly empty pass, so typos find something without hurting ranking. */
export async function searchProductsWithFuzzyFallback(
  params: SearchProductsParams,
): Promise<{ data: unknown }> {
  if (hasExplicitSearchMode(params)) return fetchProducts(params);

  const exact = await fetchProducts({ ...params, fuzzy: false });
  const exactCount = countProducts(exact.data);
  const effectiveLimit = params.limit ?? UPSTREAM_DEFAULT_SEARCH_LIMIT;
  const fallbackThreshold = Math.min(FUZZY_FALLBACK_THRESHOLD, effectiveLimit);

  if (exactCount === null || exactCount >= fallbackThreshold) return exact;
  if (!canFuzzyMatch(params.q)) return exact;

  const fuzzy = await fetchProducts({ ...params, fuzzy: true }).catch(
    () => null,
  );

  const exactParsed = upstreamProductSearchResponseSchema.safeParse(exact.data);
  const fuzzyParsed = upstreamProductSearchResponseSchema.safeParse(
    fuzzy?.data,
  );

  if (!exactParsed.success || !fuzzyParsed.success) return exact;

  return {
    data: {
      products: mergeByEan(
        exactParsed.data.products,
        fuzzyParsed.data.products,
        effectiveLimit,
      ),
    },
  };
}
