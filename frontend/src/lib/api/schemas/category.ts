import { z } from "zod";

import { priceMetaSchema, searchHitSchema } from "@/lib/api/schemas/price";

export const categoryTypeSchema = z.object({
  id: z.string(),
  slug: z.string(),
  nameHr: z.string(),
  nameEn: z.string(),
  products: z.number().int(),
});

export const categoryAisleSchema = categoryTypeSchema.extend({
  types: z.array(categoryTypeSchema),
});

export const categoriesSchema = z.object({
  aisles: z.array(categoryAisleSchema),
  meta: priceMetaSchema,
});

export const categoryProductsSchema = z.object({
  items: z.array(searchHitSchema),
  total: z.number().int(),
  meta: priceMetaSchema,
});

export const aisleFirstProductsSchema = z.object({
  aisleId: z.string(),
  items: z.array(searchHitSchema),
});

export const firstProductsSchema = z.object({
  aisles: z.array(aisleFirstProductsSchema),
  meta: priceMetaSchema,
});

export const productTaxonomySchema = z.object({
  key: z.string(),
  aisleId: z.string(),
  typeId: z.string(),
});

export type CategoryType = z.infer<typeof categoryTypeSchema>;
export type CategoryAisle = z.infer<typeof categoryAisleSchema>;
export type ProductTaxonomy = z.infer<typeof productTaxonomySchema>;
