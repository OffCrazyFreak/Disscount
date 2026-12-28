import { z } from "zod";

import { priceMetaSchema } from "@/lib/api/schemas/price";
import { storeResponseSchema } from "@/lib/cijene-api/schemas";

export const locationSourceSchema = z.enum([
  "upstream",
  "chain_locator",
  "dgu",
  "geoapify",
  "nominatim",
  "manual",
]);

const directoryStoreDto = storeResponseSchema
  .omit({ chain_code: true })
  .extend({
    chain: z.string(),
    locationSource: locationSourceSchema.nullable(),
  });

/** One store as the backend's GET /v1/stores sends it. */
export const directoryStoreDtoSchema = z.object({
  chain: z.string(),
  code: z.string(),
  type: z.string().nullable(),
  address: z.string().nullable(),
  city: z.string().nullable(),
  zipcode: z.string().nullable(),
  phone: z.string().nullable(),
  lat: z.number().nullable(),
  lon: z.number().nullable(),
  locationSource: locationSourceSchema.nullable(),
});

export const storeDirectoryDtoSchema = z.object({
  stores: z.array(directoryStoreDtoSchema),
  meta: priceMetaSchema,
  dguDate: z.iso.date().nullable(),
});

export const storeDirectoryResponse = z.object({
  stores: z.array(directoryStoreDto),
  generatedAt: z.iso.datetime(),
  /** The DGU address register's own date, for the map credit its licence asks for. */
  dguDate: z.iso.date().nullable().optional(),
});

export type DirectoryStoreDto = z.infer<typeof directoryStoreDto>;
export type StoreDirectoryDto = z.infer<typeof storeDirectoryDtoSchema>;
export type StoreDirectoryResponse = z.infer<typeof storeDirectoryResponse>;
