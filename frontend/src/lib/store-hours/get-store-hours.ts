import "server-only";

import { BACKEND_ORIGIN } from "@/lib/api/backend-origin";
import type { CompactStoreHoursResponse } from "@/lib/api/schemas";
import { storeHoursRowsDtoSchema } from "@/lib/api/schemas";
import {
  buildStoreHours,
  hoursWindow,
} from "@/lib/store-hours/build-store-hours";
import { encodeStoreHours } from "@/lib/store-hours/compact-store-hours";
import { croatianHolidaysBetween } from "@/lib/store-hours/croatian-holidays";

// Per process: hours change weekly at most, and the Sunday poll lands within the hour.
const MEMO_MS = 10 * 60 * 1000;

const BACKEND_TIMEOUT_MS = 10_000;

let memo: { value: CompactStoreHoursResponse; at: number } | null = null;

async function fetchHoursRows() {
  const response = await fetch(`${BACKEND_ORIGIN}/v1/store-hours`, {
    cache: "no-store",
    signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Store hours answered ${response.status}`);
  }

  return storeHoursRowsDtoSchema.parse(await response.json());
}

// The price worker crawls the hours; until its first weekly crawl finishes the set says `complete: false`.
export async function getStoreHours(): Promise<CompactStoreHoursResponse> {
  if (memo && Date.now() - memo.at < MEMO_MS) return memo.value;

  const now = new Date();
  const window = hoursWindow(now);
  const { stores, overlays, complete } = await fetchHoursRows();
  const value = {
    ...encodeStoreHours({
      stores: buildStoreHours(stores, overlays, window),
      holidays: croatianHolidaysBetween(window.from, window.to),
      generatedAt: now.toISOString(),
    }),
    complete,
  };

  // An incomplete set is kept for a minute only, so the first finished crawl shows soon after.
  memo = { value, at: complete ? Date.now() : Date.now() - MEMO_MS + 60_000 };

  return value;
}
