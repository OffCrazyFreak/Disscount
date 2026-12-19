import "server-only";

import { z } from "zod";

import {
  directoryStoreDtoSchema,
  storeDirectoryDtoSchema,
} from "@/lib/api/schemas";
import { BACKEND_ORIGIN } from "@/lib/api/backend-origin";
import { StoreResponse } from "@/lib/cijene-api/schemas";

// The worker keeps the stores and their pins in the price data; the backend answers 503 before its first import.
const BACKEND_TIMEOUT_MS = 10_000;

export type PricedStore = z.infer<typeof directoryStoreDtoSchema>;

/** Every store in our price data with its pin, phone and where the pin came from, and the DGU register's date. */
export async function fetchStoreDirectory(): Promise<
  z.infer<typeof storeDirectoryDtoSchema>
> {
  const response = await fetch(`${BACKEND_ORIGIN}/v1/stores`, {
    cache: "no-store",
    signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Store list answered ${response.status}`);
  }

  return storeDirectoryDtoSchema.parse(await response.json());
}

async function fetchStoreRows(): Promise<PricedStore[]> {
  return (await fetchStoreDirectory()).stores;
}

/** The same stores in cijene.dev's shape, which the offers still read. */
export async function fetchPricedStores(): Promise<StoreResponse[]> {
  return (await fetchStoreRows()).map((store) => ({
    chain_code: store.chain,
    code: store.code,
    type: store.type,
    address: store.address,
    city: store.city,
    zipcode: store.zipcode,
    lat: store.lat,
    lon: store.lon,
    phone: store.phone,
  }));
}

/** Stable key for a store across the price data, the hours tables and the URL. */
export function storeKey(chain: string, code: string): string {
  return `${chain}:${code}`;
}
