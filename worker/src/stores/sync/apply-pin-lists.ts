import { cleanUpstreamAddress } from "../address-key.js";
import { PIN_CORRECTIONS } from "../pin-corrections.js";
import { PIN_HOLDS } from "../pin-holds.js";
import { PIN_OVERRIDES, usableOverride } from "../pin-overrides.js";
import type { IStoreRow, SaveLocation } from "../pin-repository.js";
import { storeKey } from "../store-key.js";
import { isStalePin } from "./sync-target.js";

interface IPinLists {
  overrides: Map<string, { lat: number; lon: number }>;
  holds: Set<string>;
  corrections: Map<string, { address: string; lat: number; lon: number }>;
}

interface IListWriter {
  save: SaveLocation;
  clearPin: (chain: string, code: string) => Promise<void>;
}

const SHIPPED: IPinLists = {
  overrides: PIN_OVERRIDES,
  holds: PIN_HOLDS,
  corrections: PIN_CORRECTIONS,
};

/**
 * The lists in code are the only hand-placed pins, so removing an entry hands its store back to the sync.
 * Runs every worker run, as it needs no network: a pin for an address the chain has since changed belongs to the old
 * building, so it comes off the map at once and waits for the next lookup.
 */
export async function applyPinLists(
  stores: IStoreRow[],
  writer: IListWriter,
  lists = SHIPPED,
): Promise<void> {
  for (const store of stores) {
    const key = storeKey(store.chain, store.code);
    const address = cleanUpstreamAddress(store.address);
    const override = usableOverride(lists.overrides, key);
    const correction = lists.corrections.get(key);

    if (override) {
      if (store.pinSource === "manual" && samePoint(store, override)) continue;

      await writer.save(
        { chain: store.chain, code: store.code, address },
        { ...override, source: "manual", precision: "building" },
      );
    } else if (
      lists.holds.has(key) ||
      store.pinSource === "manual" ||
      isStalePin(store)
    ) {
      if (store.lat != null) await writer.clearPin(store.chain, store.code);
    } else if (
      // Only the register pin verified wrong for this very address is replaced.
      store.pinSource === "dgu" &&
      correction?.address === address &&
      store.pinAddress === address &&
      !samePoint(store, correction)
    ) {
      await writer.save(
        { chain: store.chain, code: store.code, address },
        {
          lat: correction.lat,
          lon: correction.lon,
          source: "dgu",
          precision: "building",
        },
      );
    }
  }
}

function samePoint(store: IStoreRow, point: { lat: number; lon: number }) {
  return store.lat === point.lat && store.lon === point.lon;
}
