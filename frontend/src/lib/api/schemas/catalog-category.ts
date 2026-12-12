// The old photo catalogue's category shapes, mirrored only for the contract test until its endpoints go.
import { z } from "zod";

import { pageSchema } from "@/lib/api/schemas/page";

export const catalogDepartmentSchema = z.object({
  slug: z.string(),
  productCount: z.number().int(),
});

export const catalogCategorySchema = z.object({
  slug: z.string(),
  department: z.string(),
  indexable: z.boolean(),
  productCount: z.number().int(),
});

export const catalogCategoriesSchema = z.object({
  departments: z.array(catalogDepartmentSchema),
  categories: z.array(catalogCategorySchema),
});

export const categoryProductSchema = z.object({
  ean: z.string(),
  name: z.string().nullable(),
  brand: z.string().nullable(),
});

export const categoryProductsPageSchema = pageSchema(categoryProductSchema);

export const productCategorySchema = z.object({
  ean: z.string(),
  department: z.string().nullable(),
  category: z.string().nullable(),
});
