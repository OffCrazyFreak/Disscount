import "server-only";

import type { StoreAttributes } from "@/lib/cijene-api/server/own-price-shapes";
import {
  fetchUpstreamStores,
  storeKey,
} from "@/lib/store-locations/upstream-stores";

// cijene.dev's store list changes when chains open stores, so one fetch an hour per instance keeps its load low.
const FRESH_MS = 60 * 60 * 1000;

// After a failure, prices go out without coordinates for a while instead of each request waiting on cijene.dev again.
const RETRY_AFTER_FAILURE_MS = 5 * 60 * 1000;

// Our own prices must not wait on cijene.dev for long; their coordinates are an extra.
const WAIT_MS = 3000;

let memo: { value: StoreAttributes; until: number } | null = null;
let pending: Promise<StoreAttributes> | null = null;

async function loadStoreAttributes(): Promise<StoreAttributes> {
  const stores = await fetchUpstreamStores();

  return new Map(
    stores.map((store) => [
      storeKey(store.chain_code, store.code),
      {
        lat: store.lat,
        lon: store.lon,
        phone: store.phone,
        zipcode: store.zipcode,
      },
    ]),
  );
}

function refresh(): Promise<StoreAttributes> {
  pending ??= loadStoreAttributes()
    .then((value) => {
      memo = { value, until: Date.now() + FRESH_MS };
      return value;
    })
    .catch(() => {
      const value = memo?.value ?? new Map();
      memo = { value, until: Date.now() + RETRY_AFTER_FAILURE_MS };
      return value;
    })
    .finally(() => {
      pending = null;
    });

  return pending;
}

/** Coordinates, phones and zipcodes as cijene.dev sends them; an old or empty list while it is slow or down. */
export async function getStoreAttributes(): Promise<StoreAttributes> {
  if (memo && Date.now() < memo.until) return memo.value;

  const fresh = refresh();
  if (memo) return memo.value;

  const timeout = new Promise<StoreAttributes>((resolve) =>
    setTimeout(() => resolve(new Map()), WAIT_MS),
  );

  return Promise.race([fresh, timeout]);
}
