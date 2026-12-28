import { z } from "zod";

// The backend's /v1 price shapes (pingai.price.PriceDtos); money travels in cents with its currency.
export const moneySchema = z.object({
  amountCents: z.number().int(),
  currency: z.string(),
});

export const priceMetaSchema = z.object({ version: z.string() });

export const offerStoreSchema = z.object({
  code: z.string(),
  type: z.string().nullable(),
  address: z.string().nullable(),
  city: z.string().nullable(),
  zipcode: z.string().nullable(),
  lat: z.number().nullable(),
  lon: z.number().nullable(),
  distanceKm: z.number().nullable(),
});

// Croatia with a margin, as the backend checks it; the radius caps how far a list can spread.
export const nearbyAreaFields = {
  chains: z.array(z.string().min(1).max(50)).max(50).nullish(),
  lat: z.number().min(42).max(47),
  lon: z.number().min(13).max(20),
  radiusKm: z.number().min(0.1).max(50),
};

export const nearbyOffersRequestSchema = z.object({
  keys: z.array(z.string().min(1).max(50)).min(1).max(300),
  ...nearbyAreaFields,
});

export const offerSchema = z.object({
  productKey: z.string(),
  canonicalKey: z.string(),
  chain: z.string(),
  store: offerStoreSchema,
  priceDate: z.iso.date(),
  regularPrice: moneySchema,
  specialPrice: moneySchema.nullable(),
});

export const offersSchema = z.object({
  items: z.array(offerSchema),
  meta: priceMetaSchema,
});

export const storesAtPriceSchema = z.object({
  chain: z.string(),
  priceDate: z.iso.date(),
  regularPrice: moneySchema,
  specialPrice: moneySchema.nullable(),
  stores: z.array(z.string()),
});

export const storesByPriceSchema = z.object({
  productKey: z.string(),
  canonicalKey: z.string(),
  prices: z.array(storesAtPriceSchema),
  meta: priceMetaSchema,
});

export const chainPriceSchema = z.object({
  chain: z.string(),
  code: z.string(),
  name: z.string().nullable(),
  brand: z.string().nullable(),
  category: z.string().nullable(),
  unit: z.string().nullable(),
  quantity: z.string().nullable(),
  minPrice: moneySchema,
  maxPrice: moneySchema,
  avgPrice: moneySchema,
  priceDate: z.iso.date(),
});

// The pack size the worker reads from chain names, in the unit a unit price is per (issue #871).
const packSizeFields = {
  quantity: z.string().nullable(),
  unit: z.enum(["kg", "l", "kom", "m"]).nullable(),
};

export const priceProductSchema = z.object({
  key: z.string(),
  canonicalKey: z.string(),
  name: z.string().nullable(),
  brand: z.string().nullable(),
  // Where the category pages list it: null unless its label is checked or a sure guess.
  aisleId: z.string().nullable(),
  typeId: z.string().nullable(),
  ...packSizeFields,
  chains: z.array(chainPriceSchema),
  meta: priceMetaSchema,
});

export const askedProductSchema = z.object({
  askedKey: z.string(),
  product: priceProductSchema.nullable(),
});

export const productsSchema = z.object({
  items: z.array(askedProductSchema),
  meta: priceMetaSchema,
});

export const historyPointSchema = z.object({
  date: z.iso.date(),
  avgPrice: moneySchema.nullable(),
  minPrice: moneySchema.nullable(),
  maxPrice: moneySchema.nullable(),
  stores: z.number().int(),
});

export const chainHistorySchema = z.object({
  chain: z.string(),
  points: z.array(historyPointSchema),
});

export const productHistorySchema = z.object({
  key: z.string(),
  canonicalKey: z.string(),
  chains: z.array(chainHistorySchema),
});

export const chainCoverageSchema = z.object({
  chain: z.string(),
  missingDates: z.array(z.iso.date()),
});

export const priceHistorySchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  items: z.array(productHistorySchema),
  coverage: z.array(chainCoverageSchema),
  meta: priceMetaSchema,
});

export type Money = z.infer<typeof moneySchema>;
export type Offers = z.infer<typeof offersSchema>;
export type StoresByPrice = z.infer<typeof storesByPriceSchema>;
export type PriceProduct = z.infer<typeof priceProductSchema>;
export type PriceHistory = z.infer<typeof priceHistorySchema>;

export const searchHitSchema = z.object({
  key: z.string(),
  name: z.string(),
  brand: z.string().nullable(),
  typeId: z.string().nullable(),
  aisleId: z.string().nullable(),
  ...packSizeFields,
  chains: z.array(chainPriceSchema),
});

export const searchResultSchema = z.object({
  items: z.array(searchHitSchema),
  total: z.number().int(),
  meta: priceMetaSchema,
});

export const searchTypeFacetSchema = z.object({
  id: z.string(),
  count: z.number().int(),
});

export const searchAisleFacetSchema = z.object({
  id: z.string(),
  count: z.number().int(),
  types: z.array(searchTypeFacetSchema),
});

export const searchBrandFacetSchema = z.object({
  name: z.string(),
  count: z.number().int(),
});

export const searchFacetsSchema = z.object({
  aisles: z.array(searchAisleFacetSchema),
  brands: z.array(searchBrandFacetSchema),
});

export type SearchFacets = z.infer<typeof searchFacetsSchema>;

export const searchVersionSchema = z.object({
  rebuiltAt: z.string(),
  /** False while a newer import waits for its rebuild, and from a backend deployed before it said so */
  current: z.boolean().default(false),
});

export type SearchVersion = z.infer<typeof searchVersionSchema>;
export type SearchHit = z.infer<typeof searchHitSchema>;

export const priceRangesRequestSchema = z.object({
  keys: z.array(z.string().min(1).max(50)).min(1).max(100),
  chains: z.array(z.string().min(1).max(50)).min(1).max(50),
  cities: z.array(z.string().min(1).max(50)).min(1).max(1000),
});

export const productPriceRangeSchema = z.object({
  productKey: z.string(),
  minPrice: moneySchema,
  maxPrice: moneySchema,
});

export const priceRangesSchema = z.object({
  items: z.array(productPriceRangeSchema),
  meta: priceMetaSchema,
});

export type PriceRanges = z.infer<typeof priceRangesSchema>;
