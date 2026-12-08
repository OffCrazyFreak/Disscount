import {
  ListChainsResponse,
  ListStoresResponse,
  ProductResponse,
  ProductSearchResponse,
  StorePricesResponse,
  LocationPricesResponse,
  ChainStatsResponse,
  HealthCheckResponse,
  GetProductParams,
  SearchProductsParams,
  GetPricesParams,
  listChainsResponseSchema,
  listStoresResponseSchema,
  productResponseSchema,
  productSearchResponseSchema,
  storePricesResponseSchema,
  locationPricesResponseSchema,
  chainStatsResponseSchema,
  healthCheckResponseSchema,
  getProductParamsSchema,
  searchProductsParamsSchema,
  getPricesParamsSchema,
} from "@/lib/cijene-api/schemas";
import cijeneRouteClient from "@/lib/cijene-api/route-client";
import { priceHistorySchema, type PriceHistory } from "@/lib/api/schemas";
import { buildQueryString } from "@/utils/format/generic";

export async function listChains(): Promise<ListChainsResponse> {
  const response = await cijeneRouteClient.get("/api/cijene/chains");
  return listChainsResponseSchema.parse(response.data);
}

export async function listStoresByChain(
  chainCode: string,
): Promise<ListStoresResponse> {
  const response = await cijeneRouteClient.get(
    `/api/cijene/stores/${chainCode}`,
  );
  return listStoresResponseSchema.parse(response.data);
}

export async function getProductByEan(
  params: GetProductParams,
): Promise<ProductResponse> {
  const validatedParams = getProductParamsSchema.parse(params);

  const queryParams = new URLSearchParams();
  if (validatedParams.chains)
    queryParams.append("chains", validatedParams.chains);

  const response = await cijeneRouteClient.get(
    `/api/cijene/products/${validatedParams.ean}?${queryParams.toString()}`,
  );
  return productResponseSchema.parse(response.data);
}

export async function getPriceHistory(
  eans: string[],
  from: string,
): Promise<PriceHistory> {
  const response = await cijeneRouteClient.get(
    `/api/cijene/price-history?${buildQueryString({ eans: eans.join(","), from })}`,
  );
  return priceHistorySchema.parse(response.data);
}

export async function getProductByName(
  params: SearchProductsParams,
): Promise<ProductSearchResponse> {
  const validatedParams = searchProductsParamsSchema.parse(params);

  const response = await cijeneRouteClient.get(
    `/api/cijene/products?${buildQueryString(validatedParams)}`,
  );
  return productSearchResponseSchema.parse(response.data);
}

export async function getPrices(
  params: GetPricesParams,
): Promise<StorePricesResponse> {
  const validatedParams = getPricesParamsSchema.parse(params);

  const queryParams = new URLSearchParams();
  Object.entries(validatedParams).forEach(([key, value]) => {
    if (value !== undefined) {
      queryParams.append(key, value.toString());
    }
  });

  const response = await cijeneRouteClient.get(
    `/api/cijene/prices?${queryParams.toString()}`,
  );
  return storePricesResponseSchema.parse(response.data);
}

/** One request for any number of cities; the route spends the upstream calls */
export async function getLocationPrices(params: {
  eans: string;
  chains: string;
  cities: string[];
}): Promise<LocationPricesResponse> {
  const queryParams = new URLSearchParams({
    eans: params.eans,
    chains: params.chains,
  });
  params.cities.forEach((city) => queryParams.append("city", city));

  const response = await cijeneRouteClient.get(
    `/api/cijene/location-prices?${queryParams.toString()}`,
  );
  return locationPricesResponseSchema.parse(response.data);
}

export async function getChainStats(): Promise<ChainStatsResponse> {
  const response = await cijeneRouteClient.get("/api/cijene/chain-stats");
  return chainStatsResponseSchema.parse(response.data);
}

export async function healthCheck(): Promise<HealthCheckResponse> {
  const response = await cijeneRouteClient.get("/api/cijene/health");
  return healthCheckResponseSchema.parse(response.data);
}
