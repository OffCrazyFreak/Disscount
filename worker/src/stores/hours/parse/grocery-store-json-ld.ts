import { z } from "zod";

import type { TimeRangeDto } from "../hours-source-types.js";
import { dayIndex, parseClockRange } from "./hours-text.js";

// A chain's store page describes the store as schema.org GroceryStore JSON-LD (Lidl, Eurospin).
const specification = z.object({
  dayOfWeek: z.union([z.array(z.string()), z.string()]).optional(),
  validFrom: z.string().optional(),
  validThrough: z.string().optional(),
  opens: z.string(),
  closes: z.string(),
});

const storeSchema = z.object({
  "@type": z.literal("GroceryStore"),
  address: z.object({
    streetAddress: z.string(),
    addressLocality: z.string().optional(),
    postalCode: z.string().optional(),
  }),
  geo: z.object({ latitude: z.number(), longitude: z.number() }),
  openingHoursSpecification: z.array(specification).catch([]),
  specialOpeningHoursSpecification: z
    .array(specification)
    .nullish()
    .catch(null),
});

function rangesOf(spec: z.infer<typeof specification>) {
  const range = parseClockRange(
    `${spec.opens.slice(0, 5)}-${spec.closes.slice(0, 5)}`,
  );

  return range ? [range] : [];
}

export type Specification = z.infer<typeof specification>;

// A day no specification names is closed, as schema.org reads it.
export function weeklyOf(specs: Specification[]) {
  const weekly = Array.from({ length: 7 }, () => [] as TimeRangeDto[]);

  for (const spec of specs) {
    for (const day of [spec.dayOfWeek ?? []].flat()) {
      const index = dayIndex(day.replace(/^https?:\/\/schema\.org\//, ""));

      if (index !== -1) weekly[index] = rangesOf(spec);
    }
  }

  return weekly;
}

export function singleDays(specs: Specification[], today: string) {
  return specs.flatMap((spec) =>
    spec.validFrom &&
    spec.validFrom === spec.validThrough &&
    spec.validFrom >= today
      ? [{ date: spec.validFrom, ranges: rangesOf(spec) }]
      : [],
  );
}

export function groceryStoreIn(html: string) {
  for (const match of html.matchAll(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
  )) {
    try {
      const store = storeSchema.safeParse(JSON.parse(match[1]!));

      if (store.success) return store.data;
    } catch {
      // Another script block; the store's is further on.
    }
  }

  return null;
}
