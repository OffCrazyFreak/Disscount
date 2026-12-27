import { cleanUpstreamAddress } from "../../address-key.js";
import { matchLocatorStore } from "../../sync/matching/match-locator-store.js";
import type { HoursStoreTarget, IHoursRecord } from "../hours-source-types.js";

type MatchableRecord = Omit<IHoursRecord, "hours">;

function hasPoint<T extends MatchableRecord>(
  record: T,
): record is T & { lat: number; lon: number } {
  return record.lat !== undefined && record.lon !== undefined;
}

export interface IMatchedHours<T extends MatchableRecord = IHoursRecord> {
  chain: string;
  code: string;
  record: T;
}

/** By the location sync's rules, so hours land on the same store a locator pin would. */
export function matchHours<T extends MatchableRecord>(
  chain: string,
  records: T[],
  stores: readonly HoursStoreTarget[],
): IMatchedHours<T>[] {
  const chainStores = stores.filter((store) => store.chain === chain);
  const codes = chainStores.map((store) => store.code);
  const placed = records.filter(hasPoint);
  const matched: IMatchedHours<T>[] = [];

  for (const store of chainStores) {
    const record =
      records.find((candidate) => candidate.code === store.code) ??
      matchLocatorStore(
        {
          chain,
          code: store.code,
          address: cleanUpstreamAddress(store.address),
          city: store.city,
          zipcode: store.zipcode,
          skipGeoapify: false,
        },
        placed,
        codes,
      );

    if (record) matched.push({ chain, code: store.code, record });
  }

  return matched;
}
