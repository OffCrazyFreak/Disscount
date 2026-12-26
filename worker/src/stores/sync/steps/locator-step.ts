import type { SaveLocation } from "../../pin-repository.js";
import { storeLocators } from "../../sources/index.js";
import { matchLocatorStore } from "../matching/match-locator-store.js";
import type { ISyncTarget } from "../sync-target.js";
import type { ILocatorStore } from "../../store-location-types.js";

/** One chain failing only skips that chain; its stores fall through to the next source. */
export async function resolveWithLocators(
  targets: ISyncTarget[],
  chainCodesOf: (chain: string) => string[],
  save: SaveLocation,
  signal: AbortSignal,
): Promise<{
  remaining: ISyncTarget[];
  records: Map<string, ILocatorStore[]>;
}> {
  const remaining: ISyncTarget[] = [];
  // Kept for the DGU step, which checks ambiguous addresses against them.
  const records = new Map<string, ILocatorStore[]>();
  const chains = new Set(targets.map((target) => target.chain));

  for (const chain of chains) {
    const chainTargets = targets.filter((target) => target.chain === chain);
    const locator = storeLocators.find(
      (candidate) => candidate.chain === chain,
    );

    if (!locator) {
      remaining.push(...chainTargets);
      continue;
    }

    const placed = new Set<ISyncTarget>();
    // Every code the chain lists, placed stores included, so a store number two codes end in stays ambiguous.
    const chainCodes = chainCodesOf(chain);

    try {
      const chainRecords = await locator.fetchStores(signal);

      records.set(chain, chainRecords);

      for (const target of chainTargets) {
        const match = matchLocatorStore(target, chainRecords, chainCodes);
        if (!match) continue;

        await save(target, {
          lat: match.lat,
          lon: match.lon,
          source: "chain_locator",
          precision: "building",
        });
        placed.add(target);
      }
    } catch (error) {
      console.warn(`[store-locations] ${chain} locator failed`, error);
    }

    // Stores saved before a failure keep their locator pin; only the rest fall through.
    remaining.push(...chainTargets.filter((target) => !placed.has(target)));
  }

  return { remaining, records };
}
