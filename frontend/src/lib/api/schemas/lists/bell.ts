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
  /** When it last became news, null when it never was. */
  newsAt: z.string().nullable(),
});

/** A saved card in its last week; `expiresOn` is its last good day in Croatia. */
export const expiringCardSchema = z.object({
  id: z.string(),
  cardId: z.string(),
  cardName: z.string(),
  cardType: z.string(),
  chainCode: z.string().nullable(),
  storeName: z.string(),
  expiresOn: z.string(),
  isNew: z.boolean(),
  newsAt: z.string().nullable(),
});

export const watchedPriceSchema = z.object({
  productApiId: z.string(),
  bestAvgCents: z.number().nullable(),
  bestLowestCents: z.number().nullable(),
  usualCents: z.number().nullable(),
});

export const bellSchema = z.object({
  priceDrops: z.array(priceDropSchema),
  expiringCards: z.array(expiringCardSchema),
  watchedPrices: z.array(watchedPriceSchema),
});

/** The row and which of its news was shown: a further price fall is news again under the same id. */
export const shownNewsSchema = z.object({
  id: z.string(),
  newsAt: z.string(),
});

export const seenRequestSchema = z.object({ news: z.array(shownNewsSchema) });

export type ShopPriceDto = z.infer<typeof shopPriceSchema>;
export type PriceDropDto = z.infer<typeof priceDropSchema>;
export type ExpiringCardDto = z.infer<typeof expiringCardSchema>;
export type WatchedPriceDto = z.infer<typeof watchedPriceSchema>;
export type BellDto = z.infer<typeof bellSchema>;
export type ShownNews = z.infer<typeof shownNewsSchema>;
export type SeenRequest = z.infer<typeof seenRequestSchema>;
