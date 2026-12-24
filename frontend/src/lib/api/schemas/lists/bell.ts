import { z } from "zod";

/** Offers and every stated saving are judged on the chain's average; the lowest is its cheapest store. */
export const shopPriceSchema = z.object({
  chain: z.string(),
  avgCents: z.number(),
  lowestCents: z.number(),
  isSale: z.boolean(),
});

export const priceDropSchema = z.object({
  id: z.string(),
  /** The barcodes the person watches it under, more than one once barcodes are joined. */
  productApiIds: z.array(z.string()),
  name: z.string(),
  sizeAmount: z.number().nullable(),
  sizeUnit: z.string().nullable(),
  usualCents: z.number(),
  shops: z.array(shopPriceSchema),
  isNew: z.boolean(),
});

export const watchedPriceSchema = z.object({
  productApiId: z.string(),
  bestAvgCents: z.number().nullable(),
  bestLowestCents: z.number().nullable(),
  usualCents: z.number().nullable(),
});

export const bellSchema = z.object({
  priceDrops: z.array(priceDropSchema),
  watchedPrices: z.array(watchedPriceSchema),
});

export const seenRequestSchema = z.object({ ids: z.array(z.string()) });

export type ShopPriceDto = z.infer<typeof shopPriceSchema>;
export type PriceDropDto = z.infer<typeof priceDropSchema>;
export type WatchedPriceDto = z.infer<typeof watchedPriceSchema>;
export type BellDto = z.infer<typeof bellSchema>;
export type SeenRequest = z.infer<typeof seenRequestSchema>;
