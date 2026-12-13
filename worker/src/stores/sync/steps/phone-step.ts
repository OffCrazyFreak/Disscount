import { cleanUpstreamAddress } from "../../address-key.js";
import type { IStoreRow } from "../../pin-repository.js";
import { storeLocators } from "../../sources/index.js";
import type { ILocatorStore } from "../../store-location-types.js";
import { matchLocatorStore } from "../matching/match-locator-store.js";
import { log } from "../../../log.js";

/**
 * Stores without a phone take their chain finder's number, matched by the pin rules. Only finders giving each store its
 * own number take part: Konzum's, Spar's and Kaufland's carry one chain hotline for every store (checked 2026-12-13).
 */
export async function fillPhones(
  stores: IStoreRow[],
  fetched: Map<string, ILocatorStore[]>,
  savePhone: (store: IStoreRow, phone: string) => Promise<boolean>,
  signal: AbortSignal,
): Promise<number> {
  let filled = 0;

  for (const locator of storeLocators.filter((l) => l.publishesPhones)) {
    const chainStores = stores.filter((store) => store.chain === locator.chain);
    const missing = chainStores.filter((store) => !store.phone);

    if (missing.length === 0) continue;

    try {
      const records =
        fetched.get(locator.chain) ?? (await locator.fetchStores(signal));
      const codes = chainStores.map((store) => store.code);

      for (const store of missing) {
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

        if (match?.phone && (await savePhone(store, match.phone))) filled++;
      }
    } catch (error) {
      if (signal.aborted) throw error;

      log.warn("store phones not read", {
        chain: locator.chain,
        error: String(error),
      });
    }
  }

  return filled;
}
