import "server-only";

import {
  type StoreDirectoryDto,
  storeDirectoryDtoSchema,
} from "@/lib/api/schemas";
import { BACKEND_ORIGIN } from "@/lib/api/backend-origin";

// The worker keeps the stores and their pins in the price data; the backend answers 503 before its first import.
const BACKEND_TIMEOUT_MS = 10_000;

/** Every store in our price data with its pin, phone and where the pin came from, and the DGU register's date. */
export async function fetchStoreDirectory(): Promise<StoreDirectoryDto> {
  const response = await fetch(`${BACKEND_ORIGIN}/v1/stores`, {
    cache: "no-store",
    signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Store list answered ${response.status}`);
  }

  return storeDirectoryDtoSchema.parse(await response.json());
}

/** Stable key for a store across the price data, the hours tables and the URL. */
export function storeKey(chain: string, code: string): string {
  return `${chain}:${code}`;
}
