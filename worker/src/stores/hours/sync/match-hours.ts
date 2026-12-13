import type { IStoreRow } from "../../pin-repository.js";
import { cleanUpstreamAddress } from "../../address-key.js";
import { matchLocatorStore } from "../../sync/matching/match-locator-store.js";
import type { IHoursRecord } from "../hours-source-types.js";

type PlacedRecord = IHoursRecord & { lat: number; lon: number };

function hasPoint(record: IHoursRecord): record is PlacedRecord {
  return record.lat !== undefined && record.lon !== undefined;
}

export interface IMatchedHours {
  chain: string;
  code: string;
  record: IHoursRecord;
}

/** By the location sync's rules, so hours land on the same store a locator pin would. */
export function matchHours(
  chain: string,
  records: IHoursRecord[],
  stores: IStoreRow[],
): IMatchedHours[] {
  const chainStores = stores.filter((store) => store.chain === chain);
  const codes = chainStores.map((store) => store.code);
  const placed = records.filter(hasPoint);
  const matched: IMatchedHours[] = [];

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
