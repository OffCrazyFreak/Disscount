import { delay } from "../../http.js";
import type { SaveLocation } from "../../pin-repository.js";
import type { IResolvedLocation } from "../../store-location-types.js";
import type { ISyncTarget } from "../sync-target.js";

type Geocode = (
  address: string,
  city: string | null,
  signal: AbortSignal,
) => Promise<IResolvedLocation | null>;

interface IGeocoderStepOptions {
  geocode: Geocode;
  /** Most requests one run may spend, so quota lasts across days. */
  limit: number;
  intervalMs: number;
  save: SaveLocation;
}

interface IGeocoderStepResult {
  remaining: ISyncTarget[];
  /** Targets this provider answered for and could not place. */
  failed: ISyncTarget[];
}

/** Targets past the limit stay untouched, so the next run picks them up. */
export async function resolveWithGeocoder(
  targets: ISyncTarget[],
  { geocode, limit, intervalMs, save }: IGeocoderStepOptions,
  signal: AbortSignal,
): Promise<IGeocoderStepResult> {
  const remaining: ISyncTarget[] = [];
  const failed: ISyncTarget[] = [];
  let spent = 0;

  for (const target of targets) {
    const query = target.lookup ?? target;

    if (!query.address || spent >= limit) {
      remaining.push(target);
      continue;
    }

    signal.throwIfAborted();

    if (spent > 0) await delay(intervalMs, signal);
    spent++;

    try {
      const location = await geocode(query.address, query.city, signal);

      if (location) {
        await save(target, location);
        continue;
      }

      failed.push(target);
    } catch (error) {
      if (signal.aborted) throw error;

      // A rate limit or outage says nothing about the address, so retry next run, not after the 7-day backoff.
      console.warn(
        `[store-locations] geocoding ${target.chain}:${target.code} failed`,
        error,
      );
    }

    remaining.push(target);
  }

  return { remaining, failed };
}
