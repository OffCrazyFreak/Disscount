import "server-only";

import type { StoreAttributes } from "@/lib/cijene-api/server/own-price-shapes";
import {
  fetchPricedStores,
  storeKey,
} from "@/lib/store-locations/priced-stores";

// Pins change at most daily, when the worker looks them up, so one fetch an hour per instance is enough.
const FRESH_MS = 60 * 60 * 1000;

// After a failure, prices go out without coordinates for a while, so requests stop waiting on the store list.
const RETRY_AFTER_FAILURE_MS = 5 * 60 * 1000;

// Prices must not wait on the store list for long; coordinates are an extra.
const WAIT_MS = 3000;

let memo: { value: StoreAttributes; until: number } | null = null;
let pending: Promise<StoreAttributes> | null = null;

async function loadStoreAttributes(): Promise<StoreAttributes> {
  const stores = await fetchPricedStores();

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

/** Coordinates, phones and zipcodes from our store list; an old or empty list while it is slow or down. */
export async function getStoreAttributes(): Promise<StoreAttributes> {
  if (memo && Date.now() < memo.until) return memo.value;

  const fresh = refresh();
  if (memo) return memo.value;

  const timeout = new Promise<StoreAttributes>((resolve) =>
    setTimeout(() => resolve(new Map()), WAIT_MS),
  );

  return Promise.race([fresh, timeout]);
}
