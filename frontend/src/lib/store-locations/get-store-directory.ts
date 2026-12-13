import "server-only";

import { StoreDirectoryResponse } from "@/lib/api/schemas";
import { cleanUpstreamAddress } from "@/lib/store-locations/address-key";
import { fetchStoreRows } from "@/lib/store-locations/priced-stores";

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
  const stores = (await fetchStoreRows()).map((store) => ({
    ...store,
    address: cleanUpstreamAddress(store.address),
  }));
  const value = { stores, generatedAt: new Date().toISOString() };

  memo = { value, at: Date.now() };

  return value;
}
