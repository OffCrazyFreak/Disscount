import { z } from "zod";

import {
  moneySchema,
  nearbyAreaFields,
  offerStoreSchema,
  priceMetaSchema,
} from "@/lib/api/schemas/price";

// The backend's /v1/basket-plans shapes (pingai.price.basket.BasketDtos, #277).
export const basketItemRequestSchema = z.object({
  key: z.string().min(1).max(50),
  amount: z.number().min(0.001).max(999),
});

export const basketPlanRequestSchema = z.object({
  items: z.array(basketItemRequestSchema).min(1).max(100),
  ...nearbyAreaFields,
});

export type BasketPlanRequest = z.infer<typeof basketPlanRequestSchema>;

export const basketLineSchema = z.object({
  key: z.string(),
  unitPrice: moneySchema,
  total: moneySchema,
});

export const basketStoreSchema = z.object({
  chain: z.string(),
  store: offerStoreSchema,
  itemsFound: z.number().int(),
  total: moneySchema,
  lines: z.array(basketLineSchema),
  missingKeys: z.array(z.string()),
});

export const basketStopSchema = z.object({
  chain: z.string(),
  store: offerStoreSchema,
  keys: z.array(z.string()),
  subtotal: moneySchema,
});

export const basketSplitSchema = z.object({
  stops: z.array(basketStopSchema),
  total: moneySchema,
  saving: moneySchema,
  savingPercent: z.number(),
});

export const basketPlanSchema = z.object({
  itemCount: z.number().int(),
  stores: z.array(basketStoreSchema),
  split: basketSplitSchema.nullable(),
  meta: priceMetaSchema,
});

export type BasketPlan = z.infer<typeof basketPlanSchema>;
export type BasketStore = z.infer<typeof basketStoreSchema>;
export type BasketSplit = z.infer<typeof basketSplitSchema>;
