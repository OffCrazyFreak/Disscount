import { z } from "zod";
import { LOCALES } from "@/i18n/locales";

import { offerStoreSchema } from "@/lib/api/schemas/price";

export const listChainsResponseSchema = z.object({
  chains: z.array(z.string()),
});

export type ListChainsResponse = z.infer<typeof listChainsResponseSchema>;

// Our offers fill this shape by spreading the offer's store (price-shapes.ts), so it shares their fields.
const storeFields = {
  ...offerStoreSchema.omit({ distanceKm: true }).shape,
  phone: z.string().nullable(),
};

const storeSchema = z.object({ chain_id: z.number(), ...storeFields });

export const storeResponseSchema = z.object({
  chain_code: z.string(),
  ...storeFields,
});

export const listStoresResponseSchema = z.object({
  stores: z.array(storeResponseSchema),
});

export type ListStoresResponse = z.infer<typeof listStoresResponseSchema>;

// Upstream serialises Python Decimals: dot-decimal text such as "1.29", rarely "1E+1".
const PRICE_TEXT = /^\d+(\.\d+)?(E[+-]?\d+)?$/i;

function isReadablePrice(text: string): boolean {
  return PRICE_TEXT.test(text) && Number.isFinite(Number.parseFloat(text));
}

// Upstream sometimes publishes 0.00; anything under a cent shows as 0,00 € and is an error in Google's offers.
function isPositivePrice(price: number): boolean {
  return Number.isFinite(price) && price >= 0.01;
}

function toNullablePrice(text: string | null): number | null {
  if (text === null || !isReadablePrice(text)) return null;

  const price = Number.parseFloat(text);

  return isPositivePrice(price) ? price : null;
}

const upstreamChainProductResponseSchema = z.object({
  chain: z.string(),
  code: z.string(),
  name: z.string(),
  brand: z.string().nullable(),
  category: z.string().nullable(),
  unit: z.string().nullable(),
  quantity: z.string().nullable(),
  min_price: z.string(),
  max_price: z.string(),
  avg_price: z.string(),
  price_date: z.iso.date(),
});

function withReadablePrices(
  chains: z.output<typeof upstreamChainProductResponseSchema>[],
) {
  return chains.filter(
    (chain) =>
      [chain.min_price, chain.max_price, chain.avg_price].every(
        isReadablePrice,
      ) && isPositivePrice(Number.parseFloat(chain.avg_price)),
  );
}

/** Prices stay text, as on the wire, so the routes and the service worker cache keep upstream's shape. */
export const upstreamProductResponseSchema = z.object({
  ean: z.string(),
  brand: z.string().nullable(),
  name: z.string().nullable(),
  quantity: z.string().nullable(),
  unit: z.string().nullable(),
  // Our backend's main key when this key is linked to another product (plan #774, step 5); cijene.dev never sends it.
  canonical_ean: z.string().optional(),
  // Our aisle for the product, set only where the category pages list it; cijene.dev never sends it.
  aisle_id: z.string().nullable().optional(),
  // An unreadable price is dropped, because it would be NaN in every total and sort; a shape change still fails loudly.
  chains: z
    .array(upstreamChainProductResponseSchema)
    .transform(withReadablePrices),
});

export const upstreamProductSearchResponseSchema = z.object({
  products: z.array(upstreamProductResponseSchema),
});

export type UpstreamProductResponse = z.infer<
  typeof upstreamProductResponseSchema
>;

// Runs after the chain filter above, so every price here is readable and the average is positive.
function toChainPrice(text: string, average: number): number {
  const price = Number.parseFloat(text);

  return isPositivePrice(price) ? price : average;
}

function withNumericPrices(product: UpstreamProductResponse) {
  return {
    ...product,
    chains: product.chains.map((chain) => {
      const average = Number.parseFloat(chain.avg_price);

      return {
        ...chain,
        min_price: toChainPrice(chain.min_price, average),
        max_price: toChainPrice(chain.max_price, average),
        avg_price: average,
      };
    }),
  };
}

export const productResponseSchema =
  upstreamProductResponseSchema.transform(withNumericPrices);

/** The same as productResponseSchema, for a product whose fields were already checked. */
export function toProductResponse(
  product: UpstreamProductResponse,
): ProductResponse {
  return withNumericPrices({
    ...product,
    chains: withReadablePrices(product.chains),
  });
}

export const productSearchResponseSchema = z.object({
  products: z.array(productResponseSchema),
});

export type ProductResponse = z.output<typeof productResponseSchema>;
export type ChainProductResponse = ProductResponse["chains"][number];
export type ProductSearchResponse = z.output<
  typeof productSearchResponseSchema
>;

/** A price under a cent is an upstream error, so it counts as unknown. */
export function toShownPrice(amountCents: number): number | null {
  const price = amountCents / 100;

  return isPositivePrice(price) ? price : null;
}

const upstreamStorePriceSchema = z.object({
  chain: z.string(),
  ean: z.string(),
  price_date: z.iso.date(),
  regular_price: z.string().nullable(),
  special_price: z.string().nullable(),
  unit_price: z.string().nullable(),
  best_price_30: z.string().nullable(),
  anchor_price: z.string().nullable(),
  store: storeSchema,
});

export const upstreamStorePricesResponseSchema = z.object({
  store_prices: z.array(upstreamStorePriceSchema),
});

export type UpstreamStorePricesResponse = z.infer<
  typeof upstreamStorePricesResponseSchema
>;

// An unreadable store price becomes null, so readers fall back to the regular price instead of showing NaN.
const storePriceSchema = upstreamStorePriceSchema.transform((price) => ({
  ...price,
  regular_price: toNullablePrice(price.regular_price),
  special_price: toNullablePrice(price.special_price),
  unit_price: toNullablePrice(price.unit_price),
  best_price_30: toNullablePrice(price.best_price_30),
  anchor_price: toNullablePrice(price.anchor_price),
}));

export const storePricesResponseSchema = z.object({
  store_prices: z.array(storePriceSchema),
});

export type StorePrice = z.output<typeof storePriceSchema>;
export type StorePricesResponse = z.output<typeof storePricesResponseSchema>;

// Our /api/cijene/location-prices route, which reduces store prices per city
const priceRangeSchema = z.object({ min: z.number(), max: z.number() });

export const locationPricesResponseSchema = z.object({
  /** Lowest and highest shelf price per EAN across the requested cities */
  prices: z.record(z.string(), priceRangeSchema),
  /** Some cities could not be loaded, so the ranges may be incomplete */
  partial: z.boolean(),
});

export type PriceRange = z.infer<typeof priceRangeSchema>;
export type LocationPricesResponse = z.infer<
  typeof locationPricesResponseSchema
>;

const chainStatsSchema = z.object({
  chain_code: z.string(),
  price_date: z.iso.date(),
  price_count: z.number().int(),
  store_count: z.number().int(),
  created_at: z.iso.datetime(),
});

export const chainStatsResponseSchema = z.object({
  chain_stats: z.array(chainStatsSchema),
});

export type ChainStats = z.infer<typeof chainStatsSchema>;
export type ChainStatsResponse = z.infer<typeof chainStatsResponseSchema>;

export const getProductParamsSchema = z.object({
  ean: z.string(),
  chains: z.string().optional(),
});

// The backend's last page (ProductSearchController.MAX_PAGE); it refuses any later one.
export const SEARCH_LAST_PAGE = 50;

// The orders our backend's search knows; cijene.dev's fallback answers in its own.
export const PRODUCT_SORTS = [
  "best",
  "price_asc",
  "price_desc",
  "unit_price",
  "name",
] as const;

export type ProductSort = (typeof PRODUCT_SORTS)[number];

export const searchProductsParamsSchema = z.object({
  q: z.string(),
  date: z.iso.date().optional(),
  chains: z.string().optional(),
  city: z.array(z.string().trim().min(1).max(50)).max(1000).optional(),
  fuzzy: z.boolean().optional(),
  limit: z.number().min(1).max(100).optional(),
  sort: z.enum(PRODUCT_SORTS).optional(),
  page: z.number().int().min(0).max(SEARCH_LAST_PAGE).optional(),
  /** Aisles ("dairy-eggs") and types ("dairy-eggs/milk"), any of which a product may fit */
  category: z.array(z.string()).optional(),
  brand: z.array(z.string()).optional(),
});

export const searchFacetsParamsSchema = z.object({
  q: z.string().min(1),
  chains: z.string().optional(),
  category: z.array(z.string()).optional(),
  brand: z.array(z.string()).optional(),
  locale: z.enum(LOCALES),
});

const categoryOptionSchema = z.object({
  value: z.string(),
  name: z.string(),
  count: z.number(),
});

/** A search's aisles, types and brands with their counts over every match, named in the asked language. */
export const productSearchFacetsSchema = z.object({
  aisles: z.array(
    categoryOptionSchema.extend({ types: z.array(categoryOptionSchema) }),
  ),
  brands: z.array(z.object({ name: z.string(), count: z.number() })),
});

/** What saved store prices are kept under. */
export interface GetPricesParams {
  eans: string;
  chains?: string;
  city?: string;
}

export type GetProductParams = z.infer<typeof getProductParamsSchema>;
export type SearchFacetsParams = z.infer<typeof searchFacetsParamsSchema>;
export type ProductSearchFacets = z.infer<typeof productSearchFacetsSchema>;
export type AisleOption = ProductSearchFacets["aisles"][number];
export type SearchProductsParams = z.infer<typeof searchProductsParamsSchema>;

export const healthCheckResponseSchema = z.object({
  status: z.string().optional(),
  message: z.string().optional(),
});

export type HealthCheckResponse = z.infer<typeof healthCheckResponseSchema>;
