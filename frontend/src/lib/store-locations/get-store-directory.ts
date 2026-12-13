import "server-only";

import { StoreDirectoryResponse } from "@/lib/api/schemas";
import { fetchStoreDirectory } from "@/lib/store-locations/priced-stores";

/** Some chains append a postcode and town or a store code and chain, which would otherwise read as the house number. */
function cleanUpstreamAddress(address: string | null): string | null {
  if (!address) return address;

  return address
    .replace(/,\s*\d{5}\s+.*$/u, "")
    .replace(/\s+\d{4,6}\s+\p{L}+$/u, "")
    .trim();
}

// Pins change at most daily; ten minutes keeps a burst of visits on one backend request per instance.
const MEMO_MS = 10 * 60 * 1000;

let memo: { value: StoreDirectoryResponse; at: number } | null = null;
let pending: Promise<StoreDirectoryResponse> | null = null;

export async function getStoreDirectory(): Promise<StoreDirectoryResponse> {
  if (memo && Date.now() - memo.at < MEMO_MS) return memo.value;

  // A burst of visits on a cold memo shares one backend fetch.
  pending ??= buildStoreDirectory().finally(() => {
    pending = null;
  });

  return pending;
}

async function buildStoreDirectory(): Promise<StoreDirectoryResponse> {
  const directory = await fetchStoreDirectory();
  const stores = directory.stores.map((store) => ({
    ...store,
    address: cleanUpstreamAddress(store.address),
  }));
  const value = {
    stores,
    generatedAt: new Date().toISOString(),
    dguDate: directory.dguDate,
  };

  memo = { value, at: Date.now() };

  return value;
}
