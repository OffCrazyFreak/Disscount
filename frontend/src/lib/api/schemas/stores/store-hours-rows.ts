import { z } from "zod";

import {
  hoursSourceSchema,
  sundayRuleSchema,
} from "@/lib/api/schemas/stores/store-hours";

// Plain strings here: `buildStoreHours` checks each store's ranges, so one bad row drops one store, not all.
export const timeRangeWireSchema = z.object({
  opens: z.string(),
  closes: z.string(),
});

const rangesWire = z.array(timeRangeWireSchema);

export const datedRangesWireSchema = z.object({
  date: z.iso.date(),
  ranges: rangesWire,
});

/** One store's hours as the backend's GET /v1/store-hours sends them. */
export const storeHoursRowDtoSchema = z.object({
  chain: z.string(),
  code: z.string(),
  weekly: z.array(rangesWire.nullable()),
  exceptions: z.array(datedRangesWireSchema),
  sundays: sundayRuleSchema,
  source: hoursSourceSchema,
  checkUrl: z.string().nullable(),
  verifiedAt: z.iso.datetime(),
});

export const hoursOverlayDtoSchema = z.object({
  chain: z.string(),
  code: z.string(),
  date: z.iso.date(),
  ranges: rangesWire,
  source: hoursSourceSchema,
  verifiedAt: z.iso.datetime(),
});

export const storeHoursRowsDtoSchema = z.object({
  stores: z.array(storeHoursRowDtoSchema),
  overlays: z.array(hoursOverlayDtoSchema),
  complete: z.boolean(),
});

export type StoreHoursRowDto = z.infer<typeof storeHoursRowDtoSchema>;
export type HoursOverlayDto = z.infer<typeof hoursOverlayDtoSchema>;
