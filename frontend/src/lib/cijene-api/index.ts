import {
  listChains,
  listStoresByChain,
  getProductByName,
  getChainStats,
  healthCheck,
} from "@/lib/cijene-api/queries";
import { getProductByEan } from "@/lib/cijene-api/price-api/product-lookup";
import {
  useListChains,
  useListStoresByChain,
  useGetProductByEan,
  useGetProductByName,
  useGetPrices,
  useGetChainStats,
  useHealthCheck,
} from "@/lib/cijene-api/query-hooks";

export * from "@/lib/cijene-api/queries";
export * from "@/lib/cijene-api/query-hooks";

const cijeneService = {
  listChains,
  listStoresByChain,
  getProductByEan,
  getProductByName,
  getChainStats,
  healthCheck,
  useListChains,
  useListStoresByChain,
  useGetProductByEan,
  useGetProductByName,
  useGetPrices,
  useGetChainStats,
  useHealthCheck,
};

export default cijeneService;
