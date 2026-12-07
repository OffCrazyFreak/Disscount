import { z } from "zod";

// The backend's /v1 price shapes (pingai.price.PriceDtos); money travels in cents with its currency.
export const moneySchema = z.object({
  amountCents: z.number().int(),
  currency: z.string(),
});

export const priceMetaSchema = z.object({ version: z.string().nullable() });

export const offerStoreSchema = z.object({
  code: z.string(),
  type: z.string().nullable(),
  address: z.string().nullable(),
  city: z.string().nullable(),
  zipcode: z.string().nullable(),
});

export const offerSchema = z.object({
  productKey: z.string(),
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

export const priceProductSchema = z.object({
  key: z.string(),
  name: z.string().nullable(),
  brand: z.string().nullable(),
  chains: z.array(chainPriceSchema),
  meta: priceMetaSchema,
});

export type Money = z.infer<typeof moneySchema>;
export type Offers = z.infer<typeof offersSchema>;
export type PriceProduct = z.infer<typeof priceProductSchema>;
