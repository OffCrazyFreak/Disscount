import "server-only";

import { BACKEND_ORIGIN } from "@/lib/api/backend-origin";
import type { CompactStoreHoursResponse } from "@/lib/api/schemas";
import {
  compactStoreHoursResponse,
  storeHoursRowsDtoSchema,
} from "@/lib/api/schemas";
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

async function fetchHours(path: string) {
  return fetch(`${BACKEND_ORIGIN}${path}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
  });
}

/** The hours as the worker prepared them, or null while it has not (503). */
async function readPreparedHours(): Promise<CompactStoreHoursResponse | null> {
  const response = await fetchHours("/v1/store-hours/compact");

  if (response.status === 503) return null;

  if (!response.ok) {
    throw new Error(`Store hours answered ${response.status}`);
  }

  return compactStoreHoursResponse.parse(await response.json());
}

async function buildFromRows(): Promise<CompactStoreHoursResponse> {
  const response = await fetchHours("/v1/store-hours");

  if (!response.ok) {
    throw new Error(`Store hours answered ${response.status}`);
  }

  const now = new Date();
  const window = hoursWindow(now);
  const { stores, overlays, complete } = storeHoursRowsDtoSchema.parse(
    await response.json(),
  );

  return {
    ...encodeStoreHours({
      stores: buildStoreHours(stores, overlays, window),
      holidays: croatianHolidaysBetween(window.from, window.to),
      generatedAt: now.toISOString(),
    }),
    complete,
  };
}

// The price worker crawls the hours; until its first weekly crawl finishes the set says `complete: false`.
export async function getStoreHours(): Promise<CompactStoreHoursResponse> {
  if (memo && Date.now() - memo.at < MEMO_MS) return memo.value;

  const value = (await readPreparedHours()) ?? (await buildFromRows());

  // An incomplete set is kept for a minute only, so the first finished crawl shows soon after.
  memo = {
    value,
    at: value.complete ? Date.now() : Date.now() - MEMO_MS + 60_000,
  };

  return value;
}
