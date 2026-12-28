import type {
  GetPricesParams,
  GetProductParams,
  SearchFacetsParams,
  SearchProductsParams,
} from "@/lib/cijene-api/schemas";
import type { PeriodOption } from "@/typings/history-period-options";

function canonicalizeCsv(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;

  return [
    ...new Set(
      value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ]
    .sort()
    .join(",");
}

/** One cache entry per set of products and chains, whatever order or spacing a caller used. */
export function canonicalizeStorePricesParams(
  params: GetPricesParams,
): GetPricesParams {
  return {
    ...params,
    eans: canonicalizeCsv(params.eans) ?? "",
    chains: canonicalizeCsv(params.chains),
    city: params.city?.trim(),
  };
}

const productRoot = ["cijene", "product", "ean"] as const;
const productSearchRoot = ["cijene", "products", "search"] as const;

function productKey(params: GetProductParams) {
  return [...productRoot, JSON.stringify(params)] as const;
}

/** The persisted cache stores these exact values, so changing one strands every offline copy. */
export const CIJENE_QUERY_KEYS = {
  chains: ["cijene", "chains"] as const,
  chainStats: ["cijene", "chain-stats"] as const,
  health: ["cijene", "health"] as const,
  storeDirectory: ["cijene", "store-directory"] as const,
  storeHours: ["cijene", "store-hours"] as const,
  storesByChain: (chainCode: string) =>
    ["cijene", "stores", "chain", chainCode] as const,
  productRoot,
  productSearchRoot,
  product: productKey,
  // Callers that already hold a product seed it here, so a modal opened from a card is instant.
  productByEan: (ean: string) => productKey({ ean }),
  productSearch: (params: SearchProductsParams) =>
    [...productSearchRoot, JSON.stringify(params)] as const,
  // Pages of one search, apart from single searches, whose cached data has another shape.
  productSearchPages: (params: SearchProductsParams) =>
    ["cijene", "products", "search-pages", JSON.stringify(params)] as const,
  productSearchPagesRoot: ["cijene", "products", "search-pages"] as const,
  searchFacets: (params: SearchFacetsParams) =>
    ["cijene", "products", "search-facets", JSON.stringify(params)] as const,
  searchFacetsRoot: ["cijene", "products", "search-facets"] as const,
  searchVersion: ["cijene", "search-version"] as const,
  // One entry per period and sorted set of products; the range moves with the day inside the query.
  priceHistory: (eans: string[], period: PeriodOption) =>
    ["cijene", "price-history", period, eans.join(",")] as const,
  // The server seeds the product page under this key.
  productStorePrices: (params: GetPricesParams) =>
    [
      "cijene",
      "prices",
      "product",
      canonicalizeStorePricesParams(params),
    ] as const,
  locationPrices: (params: {
    eans: string;
    chains: string;
    cities: string[];
  }) => ["cijene", "prices", "locations", params] as const,
  locationPricesRoot: ["cijene", "prices", "locations"] as const,
};
