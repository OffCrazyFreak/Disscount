import { z } from "zod";

import { priceMetaSchema } from "@/lib/api/schemas/price";

export const chainSummarySchema = z.object({
  chain: z.string(),
  priceDate: z.iso.date(),
  prices: z.number().int(),
  stores: z.number().int(),
  publishedAt: z.iso.datetime(),
});

/** Every chain with the counts of its newest day, as the backend's GET /v1/chains sends it. */
export const chainsSchema = z.object({
  items: z.array(chainSummarySchema),
  meta: priceMetaSchema,
});

export type Chains = z.infer<typeof chainsSchema>;
