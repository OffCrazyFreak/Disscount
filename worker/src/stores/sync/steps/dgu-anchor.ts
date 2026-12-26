import { delay } from "../../http.js";
import { numberedRecord } from "../matching/match-locator-store.js";
import { withoutSharedPoints } from "../matching/shared-points.js";
import type { ISyncTarget } from "../sync-target.js";
import type {
  ILocatorStore,
  IResolvedLocation,
} from "../../store-location-types.js";

type Point = { lat: number; lon: number };

// Geoapify's free plan allows 5 requests a second.
const GEOAPIFY_INTERVAL_MS = 250;

/** Settles a DGU address that exists in several places of one town, held to the locator step's rules. */
export function createDguAnchor(
  records: Map<string, ILocatorStore[]>,
  chainCodesOf: (chain: string) => string[],
  // Null until a Geoapify key is set, so only locator records settle a place.
  geocode:
    | ((
        address: string,
        city: string | null,
        signal: AbortSignal,
      ) => Promise<IResolvedLocation | null>)
    | null,
  signal: AbortSignal,
): (target: ISyncTarget) => Promise<Point | null> {
  let geocoded = 0;

  return async (target) => {
    const chainCodes = chainCodesOf(target.chain);
    const record = numberedRecord(
      target,
      withoutSharedPoints(records.get(target.chain) ?? []),
      chainCodes,
    );

    // A village point may make a number contested but never places a store.
    if (record) return record.approximate ? null : record;

    if (!target.address || target.skipGeoapify) return null;
    if (!geocode) return null;

    if (geocoded++ > 0) await delay(GEOAPIFY_INTERVAL_MS, signal);

    try {
      return await geocode(target.address, target.city, signal);
    } catch (error) {
      if (signal.aborted) throw error;

      return null;
    }
  };
}
