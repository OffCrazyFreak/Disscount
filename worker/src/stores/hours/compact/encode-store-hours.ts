import { daysBetween } from "../zagreb-clock.js";
import type { MergedStoreHours } from "./merge-store-hours.js";

function createTable<T>() {
  const positions = new Map<string, number>();
  const items: T[] = [];

  return {
    items,
    indexOf(value: T): number {
      const key = JSON.stringify(value);
      const known = positions.get(key);

      if (known !== undefined) return known;

      positions.set(key, items.length);
      items.push(value);

      return items.length - 1;
    },
  };
}

/** Most stores of a chain share a week, so each points into shared tables; the web app's `decodeStoreHours` reads it. */
export function encodeStoreHours(
  merged: Record<string, MergedStoreHours>,
  baseDate: string,
) {
  const weeklyTemplates = createTable<MergedStoreHours["weekly"]>();
  const datedLists = createTable<unknown[]>();
  const verifiedTimes = createTable<string>();
  const checkUrls = createTable<string>();
  const stores: Record<string, unknown[]> = {};

  for (const [key, store] of Object.entries(merged)) {
    stores[key] = [
      weeklyTemplates.indexOf(store.weekly),
      datedLists.indexOf(
        store.dated.map(({ date, ranges, verifiedAt }) => [
          daysBetween(baseDate, date),
          ranges,
          verifiedTimes.indexOf(verifiedAt),
        ]),
      ),
      verifiedTimes.indexOf(store.verifiedAt),
      store.checkUrl === null ? null : checkUrls.indexOf(store.checkUrl),
      store.source,
      store.sundays,
    ];
  }

  return {
    weeklyTemplates: weeklyTemplates.items,
    baseDate,
    datedLists: datedLists.items,
    verifiedTimes: verifiedTimes.items,
    checkUrls: checkUrls.items,
    stores,
  };
}
