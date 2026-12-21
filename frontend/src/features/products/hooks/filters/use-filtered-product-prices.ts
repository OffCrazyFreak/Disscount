"use client";

import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { getLocationPrices } from "@/lib/cijene-api/queries";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import type { IProductListItem } from "@/features/products/typings/product-list-price-types";
import { summarizeChainPrices } from "@/features/products/utils/product-list-prices";
import { normalizeChainCode } from "@/features/products/utils/product-filters";

interface IUseFilteredProductPricesOptions {
  products: ProductResponse[];
  allowedChains: string[] | null;
  selectedLocations: string[];
  selectedSourceCities: string[];
}

// One request per search page, so a next page never refetches, or loses, the prices of pages already shown.
const EANS_PER_REQUEST = 100;

function sortedUnique(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()))]
    .filter(Boolean)
    .sort();
}

export default function useFilteredProductPrices({
  products,
  allowedChains,
  selectedLocations,
  selectedSourceCities,
}: IUseFilteredProductPricesOptions) {
  const eanGroups: string[] = [];
  for (let start = 0; start < products.length; start += EANS_PER_REQUEST) {
    const group = products.slice(start, start + EANS_PER_REQUEST);
    eanGroups.push(sortedUnique(group.map((product) => product.ean)).join(","));
  }
  const chains = sortedUnique(allowedChains ?? []).join(",");
  const cities = sortedUnique(selectedSourceCities);
  const allowedChainKeys = useMemo(
    () =>
      allowedChains === null
        ? null
        : new Set(allowedChains.map(normalizeChainCode)),
    [allowedChains],
  );
  const needsLocationPrices = selectedLocations.length > 0;

  const priceState = useQueries({
    queries: eanGroups.map((eans) => ({
      queryKey: CIJENE_QUERY_KEYS.locationPrices({ eans, chains, cities }),
      queryFn: () => getLocationPrices({ eans, chains, cities }),
      enabled:
        needsLocationPrices &&
        Boolean(eans) &&
        Boolean(chains) &&
        cities.length > 0,
      staleTime: 6 * 60 * 60 * 1000,
    })),
    combine: (results) => {
      const answered = results.flatMap((result) =>
        result.data ? [result.data] : [],
      );
      const data =
        answered.length === 0
          ? undefined
          : {
              prices: Object.assign(
                {},
                ...answered.map((answer) => answer.prices),
              ),
              // A failed page leaves its rows unpriced, which is what partial says.
              partial:
                answered.some((answer) => answer.partial) ||
                results.some((result) => result.isError),
            };

      return {
        data,
        isLoading: !data && results.some((result) => result.isLoading),
        isPricingPage: results.some((result) => result.isLoading),
        error: results.find((result) => result.error)?.error ?? null,
      };
    },
  });
  const priceData = priceState.data;

  const items = useMemo<IProductListItem[]>(() => {
    if (!needsLocationPrices) {
      return products.map((product) => ({
        product,
        price: summarizeChainPrices(product, allowedChainKeys),
      }));
    }

    const prices = priceData?.prices;
    if (!prices || !allowedChains) return [];

    return products.flatMap((product) => {
      const range = prices[product.ean];

      return range
        ? [
            {
              product,
              price: {
                minPrice: range.min,
                maxPrice: range.max,
                scope: "locations" as const,
              },
            },
          ]
        : [];
    });
  }, [
    allowedChainKeys,
    allowedChains,
    needsLocationPrices,
    priceData,
    products,
  ]);

  return {
    items,
    isLoading: priceState.isLoading,
    isPricingPage: priceState.isPricingPage,
    // A failed page or background refresh keeps the prices already shown.
    error: priceData ? null : priceState.error,
    hasPartialError: priceData?.partial ?? false,
  };
}
