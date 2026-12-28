"use client";

import { useMemo } from "react";
import { type QueryFunctionContext, useQueries } from "@tanstack/react-query";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { isBlockedRead } from "@/lib/cijene-api/nearby/use-is-stuck";
import { getLocationPrices } from "@/lib/cijene-api/queries";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import {
  knownRebuild,
  staleUnlessRebuilt,
  useSearchRebuild,
} from "@/lib/cijene-api/price-rebuild";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import type { IProductListItem } from "@/features/products/typings/product-list-price-types";
import { summarizeChainPrices } from "@/features/products/utils/prices/product-list-prices";
import { normalizeChainCode } from "@/features/products/utils/product-filters";

interface IUseFilteredProductPricesOptions {
  products: ProductResponse[];
  allowedChains: string[] | null;
  selectedLocations: string[];
  selectedSourceCities: string[];
  /** The search page each barcode came from; without it every product is one page. */
  pageOf?: ReadonlyMap<string, number>;
}

// One request per search page, so a next page never refetches, or loses, the prices of pages already shown.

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
  pageOf,
}: IUseFilteredProductPricesOptions) {
  const byPage = new Map<number, string[]>();
  for (const product of products) {
    const page = pageOf?.get(product.ean) ?? 0;
    byPage.set(page, [...(byPage.get(page) ?? []), product.ean]);
  }
  const eanGroups = [...byPage.keys()]
    .sort((a, b) => a - b)
    .map((page) => sortedUnique(byPage.get(page)!).join(","));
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
  const currentRebuild = useSearchRebuild(needsLocationPrices);

  const priceState = useQueries({
    queries: eanGroups.map((eans) => ({
      queryKey: CIJENE_QUERY_KEYS.locationPrices({ eans, chains, cities }),
      queryFn: async ({ client }: QueryFunctionContext) => {
        const rebuiltAt = knownRebuild(client);
        const answer = await getLocationPrices(
          { eans, chains, cities },
          rebuiltAt,
        );

        return { ...answer, rebuiltAt };
      },
      enabled:
        needsLocationPrices &&
        Boolean(eans) &&
        Boolean(chains) &&
        cities.length > 0,
      staleTime: staleUnlessRebuilt(currentRebuild),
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
                results.some(hasLoadFailed),
            };

      const pending = results.filter(
        (result) => result.isEnabled && !result.data,
      );
      const missing =
        pending.find(isBlockedRead) ??
        pending.find((result) => result.isFetching);
      return {
        data,
        missingRead: missing
          ? { fetchStatus: missing.fetchStatus, error: missing.error }
          : undefined,
        isLoading: !data && results.some((result) => result.isLoading),
        isPricingPage: results.some((result) => result.isLoading),
        // A failed page or background refresh keeps the prices already shown.
        hasFailed: !data && results.some(hasLoadFailed),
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
    missingRead: items.length
      ? undefined
      : priceData?.partial
        ? { fetchStatus: "idle" as const, error: null, partial: true }
        : priceState.missingRead,
    isLoading: priceState.isLoading,
    isPricingPage: priceState.isPricingPage,
    hasFailed: priceState.hasFailed,
    hasPartialError: priceData?.partial ?? false,
  };
}
