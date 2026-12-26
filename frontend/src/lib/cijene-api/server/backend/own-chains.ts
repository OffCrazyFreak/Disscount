import "server-only";

import { chainsSchema, storeDirectoryDtoSchema } from "@/lib/api/schemas";
import { cijeneApiV1Client } from "@/lib/cijene-api/client";
import {
  toChainList,
  toChainStats,
  toChainStores,
} from "@/lib/cijene-api/price-api/chain-shapes";
import {
  BACKEND_TIMEOUT_MS,
  beforeFirstImport,
  fromBackend,
  parseOrLog,
} from "@/lib/cijene-api/server/backend/price-backend";

async function fetchChainSummaries() {
  const chains = await fromBackend("/v1/chains", BACKEND_TIMEOUT_MS);

  return parseOrLog(chainsSchema, chains, "chains");
}

/** The chains we have prices for, in the shape /v1/chains of cijene.dev answers. */
export async function fetchOwnChains() {
  return beforeFirstImport(
    async () => ({ data: toChainList(await fetchChainSummaries()) }),
    () => cijeneApiV1Client.get("/chains/"),
  );
}

/** Each chain's newest day with its price and store counts, in the shape /v1/chain-stats of cijene.dev answers. */
export async function fetchOwnChainStats() {
  return beforeFirstImport(
    async () => ({ data: toChainStats(await fetchChainSummaries()) }),
    () => cijeneApiV1Client.get("/chain-stats/"),
  );
}

/** One chain's stores in our price data, in the shape /v1/{chain}/stores of cijene.dev answers. */
export async function fetchOwnChainStores(chainCode: string) {
  return beforeFirstImport(
    async () => {
      const stores = await fromBackend("/v1/stores", BACKEND_TIMEOUT_MS);
      const directory = parseOrLog(storeDirectoryDtoSchema, stores, "stores");

      return { data: toChainStores(directory, chainCode) };
    },
    () => cijeneApiV1Client.get(`/${encodeURIComponent(chainCode)}/stores/`),
  );
}
