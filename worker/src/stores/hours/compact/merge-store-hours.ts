import { z } from "zod";

import { log } from "../../../log.js";
import { isHoursSourceEnabled, storeFinderOf } from "../hours-chains.js";
import type { HoursSource, IDatedRanges } from "../hours-source-types.js";
import { addDays } from "../zagreb-clock.js";

// Days the web app's status can reach, plus room for a copy a phone kept; more only weighs the answer down.
const DAYS_BEFORE = 2;
const DAYS_AFTER = 45;

export interface IDateWindow {
  from: string;
  to: string;
}

export interface IHoursRow {
  chain: string;
  code: string;
  weekly: unknown;
  exceptions: IDatedRanges[];
  sundays: string;
  source: HoursSource;
  checkUrl: string | null;
  verifiedAt: string;
}

/** An empty code covers the whole chain. */
export interface IOverlayRow extends IDatedRanges {
  chain: string;
  code: string;
  source: HoursSource;
  verifiedAt: string;
}

const clockTime = z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/);

const rangesSchema = z.array(
  z
    .object({ opens: clockTime, closes: clockTime })
    .refine((range) => range.opens !== range.closes),
);

const storeHoursSchema = z.object({
  weekly: z.array(rangesSchema.nullable()).length(7),
  dated: z.array(
    z.object({
      date: z.iso.date(),
      ranges: rangesSchema,
      verifiedAt: z.iso.datetime(),
    }),
  ),
  sundays: z.enum(["dated", "weekly"]),
  source: z.enum(["chain", "osm"]),
  verifiedAt: z.iso.datetime(),
  checkUrl: z.url({ protocol: /^https?$/ }).nullable(),
});

export type MergedStoreHours = z.infer<typeof storeHoursSchema>;

type DatedHours = MergedStoreHours["dated"][number];

export function hoursWindow(today: string): IDateWindow {
  return { from: addDays(today, -DAYS_BEFORE), to: addDays(today, DAYS_AFTER) };
}

function groupOverlays(overlays: IOverlayRow[], { from, to }: IDateWindow) {
  const byStore = new Map<string, DatedHours[]>();

  for (const { chain, code, source, date, ranges, verifiedAt } of overlays) {
    if (date < from || date > to || !isHoursSourceEnabled(chain, source)) {
      continue;
    }

    const key = `${chain}:${code}`;

    byStore.set(key, [
      ...(byStore.get(key) ?? []),
      { date, ranges, verifiedAt },
    ]);
  }

  return byStore;
}

// One date can come from two feeds, so the latest wins; on a tie the more specific layer does.
function mergeDated(...layers: DatedHours[][]): DatedHours[] {
  const byDate = new Map<string, DatedHours>();

  for (const entry of layers.flat()) {
    const kept = byDate.get(entry.date);

    if (!kept || entry.verifiedAt > kept.verifiedAt) {
      byDate.set(entry.date, entry);
    }
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Each store's week with its own exceptions and its chain's announcements merged, keyed `chain:code`. */
export function mergeStoreHours(
  rows: IHoursRow[],
  overlays: IOverlayRow[],
  window: IDateWindow,
): Record<string, MergedStoreHours> {
  const announced = groupOverlays(overlays, window);
  const stores: Record<string, MergedStoreHours> = {};

  for (const row of rows) {
    if (!isHoursSourceEnabled(row.chain, row.source)) continue;

    const { verifiedAt } = row;
    const key = `${row.chain}:${row.code}`;
    const exceptions = row.exceptions
      .filter(({ date }) => date >= window.from && date <= window.to)
      .map(({ date, ranges }) => ({ date, ranges, verifiedAt }));

    // The web app refuses the whole answer over one malformed store, so that store is left out here.
    const hours = storeHoursSchema.safeParse({
      weekly: row.weekly,
      dated: mergeDated(
        exceptions,
        announced.get(key) ?? [],
        announced.get(`${row.chain}:`) ?? [],
      ),
      sundays: row.sundays,
      source: row.source,
      verifiedAt,
      checkUrl: row.checkUrl ?? storeFinderOf(row.chain),
    });

    if (hours.success) {
      stores[key] = hours.data;
    } else {
      log.warn("store hours left out", {
        store: key,
        error: hours.error.issues[0]?.message,
      });
    }
  }

  return stores;
}
