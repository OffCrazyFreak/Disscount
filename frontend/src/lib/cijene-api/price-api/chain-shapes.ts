import type { Chains, StoreDirectoryDto } from "@/lib/api/schemas";
import type {
  ChainStatsResponse,
  ListChainsResponse,
  ListStoresResponse,
} from "@/lib/cijene-api/schemas";

// The shapes cijene.dev answers, which saved data and installed apps have.

export function toChainList({ items }: Chains): ListChainsResponse {
  return { chains: items.map(({ chain }) => chain) };
}

export function toChainStats({ items }: Chains): ChainStatsResponse {
  return {
    chain_stats: items.map((summary) => ({
      chain_code: summary.chain,
      price_date: summary.priceDate,
      price_count: summary.prices,
      store_count: summary.stores,
      created_at: summary.publishedAt,
    })),
  };
}

export function toChainStores(
  { stores }: StoreDirectoryDto,
  chainCode: string,
): ListStoresResponse {
  return {
    stores: stores
      .filter((store) => store.chain === chainCode)
      .map(({ chain, locationSource: _, ...store }) => ({
        ...store,
        chain_code: chain,
      })),
  };
}
