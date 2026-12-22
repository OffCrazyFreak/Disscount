import "server-only";

import type {
  DatedHoursDto,
  HoursOverlayDto,
  StoreHoursDto,
  StoreHoursRowDto,
} from "@/lib/api/schemas";
import { storeHoursDto } from "@/lib/api/schemas";
import {
  HOURS_CHAINS,
  isHoursSourceEnabled,
} from "@/lib/store-hours/hours-chains";
import { addDays, zagrebClock } from "@/lib/store-hours/zagreb-clock";
import { storeKey } from "@/lib/store-locations/priced-stores";

// Days the status function can reach, plus cache room; anything more only weighs down the payload.
const DAYS_BEFORE = 2;
const DAYS_AFTER = 45;

export interface IDateWindow {
  from: string;
  to: string;
}

export function hoursWindow(now: Date): IDateWindow {
  const { date: today } = zagrebClock(now);

  return { from: addDays(today, -DAYS_BEFORE), to: addDays(today, DAYS_AFTER) };
}

// An empty store code is the chain-wide row, so it shares the key shape.
function groupOverlays(overlays: HoursOverlayDto[], from: string, to: string) {
  const byStore = new Map<string, DatedHoursDto[]>();

  for (const overlay of overlays) {
    if (overlay.date < from || overlay.date > to) continue;
    if (!isHoursSourceEnabled(overlay.chain, overlay.source)) continue;

    const key = storeKey(overlay.chain, overlay.code);
    const entry = {
      date: overlay.date,
      ranges: overlay.ranges,
      verifiedAt: overlay.verifiedAt,
    };

    byStore.set(key, [...(byStore.get(key) ?? []), entry]);
  }

  return byStore;
}

// One date can come from two feeds, so the latest wins; on a tie the more specific layer does.
function mergeDated(...layers: DatedHoursDto[][]): DatedHoursDto[] {
  const byDate = new Map<string, DatedHoursDto>();

  for (const layer of layers) {
    for (const entry of layer) {
      const kept = byDate.get(entry.date);

      if (!kept || entry.verifiedAt > kept.verifiedAt) {
        byDate.set(entry.date, entry);
      }
    }
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// The backend leaves out a page the link check found gone (404 or 410), so the chain's finder stands in.
function checkUrlOf(row: StoreHoursRowDto): string | null {
  return row.checkUrl ?? HOURS_CHAINS[row.chain]?.finderUrl ?? null;
}

export function buildStoreHours(
  rows: StoreHoursRowDto[],
  overlays: HoursOverlayDto[],
  { from, to }: IDateWindow,
): Record<string, StoreHoursDto> {
  const announced = groupOverlays(overlays, from, to);
  const stores: Record<string, StoreHoursDto> = {};

  for (const row of rows) {
    if (!isHoursSourceEnabled(row.chain, row.source)) continue;

    const { verifiedAt } = row;
    const exceptions = row.exceptions
      .filter((entry) => entry.date >= from && entry.date <= to)
      .map((entry) => ({ ...entry, verifiedAt }));

    // One malformed row must not make the client reject every store.
    const hours = storeHoursDto.safeParse({
      weekly: row.weekly,
      dated: mergeDated(
        exceptions,
        announced.get(storeKey(row.chain, row.code)) ?? [],
        announced.get(storeKey(row.chain, "")) ?? [],
      ),
      sundays: row.sundays,
      source: row.source,
      verifiedAt,
      checkUrl: checkUrlOf(row),
    });

    if (hours.success) {
      stores[storeKey(row.chain, row.code)] = hours.data;
    } else {
      console.warn(
        `[store-hours] dropped ${row.chain}:${row.code}`,
        hours.error.issues[0],
      );
    }
  }

  return stores;
}
