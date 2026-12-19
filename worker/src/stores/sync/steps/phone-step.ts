import {
  addressesMatch,
  cleanUpstreamAddress,
  normalizeCity,
  parseAddress,
} from "../../address-key.js";
import type { IStoreRow } from "../../pin-repository.js";
import { storeLocators } from "../../sources/index.js";
import type { ILocatorStore } from "../../store-location-types.js";
import { matchLocatorStore } from "../matching/match-locator-store.js";
import { log } from "../../../log.js";

/** A new number for the store, or null to clear one an earlier run guessed wrong. */
type PhoneChange = { phone: string | null } | null;

/**
 * Stores take their chain finder's number: by their own code when the finder lists it, else by address when only one
 * number is listed there. Only finders giving each store its own number take part: Konzum's, Spar's and Kaufland's
 * carry one chain hotline for every store (checked 2026-12-13).
 */
export async function fillPhones(
  stores: IStoreRow[],
  fetched: Map<string, ILocatorStore[]>,
  savePhone: (store: IStoreRow, phone: string | null) => Promise<boolean>,
  signal: AbortSignal,
): Promise<number> {
  let changed = 0;

  for (const locator of storeLocators.filter((l) => l.publishesPhones)) {
    const chainStores = stores.filter((store) => store.chain === locator.chain);

    if (chainStores.length === 0) continue;

    try {
      const records =
        fetched.get(locator.chain) ?? (await locator.fetchStores(signal));
      const codes = chainStores.map((store) => store.code);

      for (const store of chainStores) {
        const change = decidePhone(store, records, codes);

        if (change && (await savePhone(store, change.phone))) changed++;
      }
    } catch (error) {
      if (signal.aborted) throw error;

      log.warn("store phones not read", {
        chain: locator.chain,
        error: String(error),
      });
    }
  }

  return changed;
}

export function decidePhone(
  store: IStoreRow,
  records: ILocatorStore[],
  codes: string[],
): PhoneChange {
  const own = records.find((record) => record.code === store.code);

  if (own) {
    return own.phone && own.phone !== store.phone ? { phone: own.phone } : null;
  }

  const match = matchLocatorStore(
    {
      chain: store.chain,
      code: store.code,
      address: cleanUpstreamAddress(store.address),
      city: store.city,
      zipcode: store.zipcode,
      skipGeoapify: false,
    },
    records,
    codes,
  );

  if (!match?.phone) return null;

  // One complex can hold several premises (Dubašljanska 80, Malinska has five), each with its own number.
  const neighbours = records.filter((record) => sameSite(record, match));
  const othersCode = match.code !== undefined && codes.includes(match.code);
  const trusted =
    !othersCode &&
    new Set(neighbours.flatMap((record) => record.phone ?? [])).size === 1;

  if (trusted) return store.phone ? null : { phone: match.phone };

  const guessed = neighbours.some((record) => record.phone === store.phone);

  return store.phone && guessed ? { phone: null } : null;
}

function sameSite(a: ILocatorStore, b: ILocatorStore): boolean {
  return (
    normalizeCity(a.city) === normalizeCity(b.city) &&
    addressesMatch(parseAddress(a.address), parseAddress(b.address))
  );
}
