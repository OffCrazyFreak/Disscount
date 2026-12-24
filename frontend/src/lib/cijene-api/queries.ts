import type { AxiosInstance } from "axios";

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
  ProductSearchFacets,
  SearchFacetsParams,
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
  productSearchFacetsSchema,
  searchFacetsParamsSchema,
  searchProductsParamsSchema,
  getPricesParamsSchema,
} from "@/lib/cijene-api/schemas";
import { readPrices } from "@/lib/cijene-api/price-api/read-prices";
import cijeneRouteClient from "@/lib/cijene-api/route-client";
import {
  priceHistorySchema,
  searchVersionSchema,
  type PriceHistory,
} from "@/lib/api/schemas";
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
  const keys = eans.join(",");

  return readPrices(
    async (api) => {
      const query = buildQueryString({ keys, from });
      const { data } = await api.get(`/v1/price-history?${query}`);

      return priceHistorySchema.parse(data);
    },
    async (routes) => {
      const query = buildQueryString({ eans: keys, from });
      const { data } = await routes.get(`/api/cijene/price-history?${query}`);

      return priceHistorySchema.parse(data);
    },
  );
}

/** rebuiltAt only changes the URL, so the service worker's cached answer from an older search table is not reused. */
export async function getProductByName(
  params: SearchProductsParams,
  rebuiltAt?: string,
): Promise<ProductSearchResponse> {
  const validatedParams = searchProductsParamsSchema.parse(params);

  const response = await cijeneRouteClient.get(
    `/api/cijene/products?${buildQueryString({ ...validatedParams, v: rebuiltAt })}`,
  );
  return productSearchResponseSchema.parse(response.data);
}

/** What a search can be narrowed to, counted over every match rather than the pages loaded so far. */
export async function getSearchFacets(
  params: SearchFacetsParams,
  rebuiltAt?: string,
): Promise<ProductSearchFacets> {
  const validatedParams = searchFacetsParamsSchema.parse(params);

  const response = await cijeneRouteClient.get(
    `/api/cijene/search-facets?${buildQueryString({ ...validatedParams, v: rebuiltAt })}`,
  );
  return productSearchFacetsSchema.parse(response.data);
}

/** When the backend last rebuilt its search table, so cached search pages older than it are fetched again. */
export async function getSearchVersion(): Promise<string> {
  async function read(client: AxiosInstance, path: string) {
    const { data } = await client.get(path);

    return searchVersionSchema.parse(data).rebuiltAt;
  }

  return readPrices(
    (api) => read(api, "/v1/search/version"),
    (routes) => read(routes, "/api/cijene/search-version"),
  );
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
export async function getLocationPrices(
  params: {
    eans: string;
    chains: string;
    cities: string[];
  },
  rebuiltAt?: string,
): Promise<LocationPricesResponse> {
  const queryParams = new URLSearchParams({
    eans: params.eans,
    chains: params.chains,
  });
  params.cities.forEach((city) => queryParams.append("city", city));
  // Only the URL changes, so the service worker's answer from an older rebuild is not reused.
  if (rebuiltAt) queryParams.set("v", rebuiltAt);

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
