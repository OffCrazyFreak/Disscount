import "server-only";

import type { z } from "zod";

import { chainsSchema, storeDirectoryDtoSchema } from "@/lib/api/schemas";
import { cijeneApiV1Client } from "@/lib/cijene-api/client";
import type {
  ChainStatsResponse,
  ListChainsResponse,
  ListStoresResponse,
} from "@/lib/cijene-api/schemas";
import {
  BACKEND_TIMEOUT_MS,
  beforeFirstImport,
  fromBackend,
  parseOrLog,
} from "@/lib/cijene-api/server/backend/price-backend";

async function fetchChainSummaries(): Promise<
  z.infer<typeof chainsSchema>["items"]
> {
  const chains = await fromBackend("/v1/chains", BACKEND_TIMEOUT_MS);

  return parseOrLog(chainsSchema, chains, "chains").items;
}

/** The chains we have prices for, in the shape /v1/chains of cijene.dev answers. */
export async function fetchOwnChains() {
  return beforeFirstImport(
    async () => ({
      data: {
        chains: (await fetchChainSummaries()).map(({ chain }) => chain),
      } satisfies ListChainsResponse,
    }),
    () => cijeneApiV1Client.get("/chains/"),
  );
}

/** Each chain's newest day with its price and store counts, in the shape /v1/chain-stats of cijene.dev answers. */
export async function fetchOwnChainStats() {
  return beforeFirstImport(
    async () => ({
      data: {
        chain_stats: (await fetchChainSummaries()).map((summary) => ({
          chain_code: summary.chain,
          price_date: summary.priceDate,
          price_count: summary.prices,
          store_count: summary.stores,
          created_at: summary.publishedAt,
        })),
      } satisfies ChainStatsResponse,
    }),
    () => cijeneApiV1Client.get("/chain-stats/"),
  );
}

/** One chain's stores in our price data, in the shape /v1/{chain}/stores of cijene.dev answers. */
export async function fetchOwnChainStores(chainCode: string) {
  return beforeFirstImport(
    async () => {
      const directory = parseOrLog(
        storeDirectoryDtoSchema,
        await fromBackend("/v1/stores", BACKEND_TIMEOUT_MS),
        "stores",
      );

      return {
        data: {
          stores: directory.stores
            .filter((store) => store.chain === chainCode)
            .map(({ chain, locationSource: _, ...store }) => ({
              ...store,
              chain_code: chain,
            })),
        } satisfies ListStoresResponse,
      };
    },
    () => cijeneApiV1Client.get(`/${encodeURIComponent(chainCode)}/stores/`),
  );
}
