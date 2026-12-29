import { cleanUpstreamAddress } from "../address-key.js";
import type { IStoreRow } from "../pin-repository.js";
import { PIN_HOLDS } from "../pin-holds.js";
import { PIN_OVERRIDES, usableOverride } from "../pin-overrides.js";
import { storeKey } from "../store-key.js";
import type { ILookupAddress } from "../store-location-types.js";

export interface ISyncTarget {
  chain: string;
  code: string;
  address: string | null;
  city: string | null;
  zipcode: string | null;
  /** Geoapify missed it within the retry window, so only Nominatim tries. */
  skipGeoapify: boolean;
  /** Geocoders search with it; the pin still records the chain's address, which the stale check uses. */
  lookup?: ILookupAddress;
}

const RETRY_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/** A pin found for an address the chain has since changed belongs to the old building. A pin saved without an address is kept. */
export function isStalePin(store: IStoreRow): boolean {
  return (
    store.pinSource !== "manual" &&
    store.pinAddress != null &&
    store.pinAddress !== cleanUpstreamAddress(store.address)
  );
}

function isRecent(at: Date | null, now: number): boolean {
  return at != null && now - at.getTime() <= RETRY_AFTER_MS;
}

/** Skips stores every source failed on this week: addresses rarely change, and daily retries spend quota. */
export function findSyncTargets(
  stores: IStoreRow[],
  now = Date.now(),
  overrides = PIN_OVERRIDES,
  holds = PIN_HOLDS,
): ISyncTarget[] {
  return (
    stores
      .filter((store) => !holds.has(storeKey(store.chain, store.code)))
      // An override that fails the checks must not hide the store from the sync.
      .filter(
        (store) =>
          !usableOverride(overrides, storeKey(store.chain, store.code), store),
      )
      .filter((store) => {
        if (store.pinSource === "manual") return false;
        if (store.lat != null) return isStalePin(store);

        return !isRecent(store.lastAttemptAt, now);
      })
      .map((store) => ({
        chain: store.chain,
        code: store.code,
        address: cleanUpstreamAddress(store.address),
        city: store.city,
        zipcode: store.zipcode,
        skipGeoapify: isRecent(store.geoapifyMissedAt, now),
      }))
  );
}
