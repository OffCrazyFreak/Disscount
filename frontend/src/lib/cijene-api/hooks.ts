import { useStoreDirectory } from "@/lib/api/store-directory";
import { useMemo } from "react";
import { getLocationLabel } from "@/utils/format/labels";
import { IStoreLocation } from "@/typings/store-location";

export function useAllLocations() {
  // The store list saved for offline use, so the same 6,500 stores are not kept a second time.
  const {
    data: storesData,
    isLoading: storesLoading,
    error: storesError,
  } = useStoreDirectory();

  const locations = useMemo<Array<IStoreLocation>>(() => {
    if (storesLoading || !storesData?.stores) {
      return [];
    }

    const cityMap = new Map<
      string,
      {
        storeCount: number;
        chains: Set<string>;
        sourceCities: Set<string>;
      }
    >();

    storesData.stores.forEach((store) => {
      if (!store.city) return;

      const city = store.city.trim();
      if (!city) return;

      const standardizedLocationName = getLocationLabel(city);

      if (!cityMap.has(standardizedLocationName)) {
        cityMap.set(standardizedLocationName, {
          storeCount: 0,
          chains: new Set(),
          sourceCities: new Set(),
        });
      }

      const cityData = cityMap.get(standardizedLocationName)!;
      cityData.storeCount++;
      cityData.chains.add(store.chain);
      cityData.sourceCities.add(city);
    });

    return Array.from(cityMap.entries())
      .map(([standardizedLocationName, data]) => ({
        name: standardizedLocationName,
        storeCount: data.storeCount,
        chains: Array.from(data.chains).sort(),
        sourceCities: Array.from(data.sourceCities).sort(),
      }))
      .sort((a, b) => b.storeCount - a.storeCount);
  }, [storesData, storesLoading]);

  return {
    data: locations,
    isLoading: storesLoading,
    error: storesError,
  };
}

import { useQuery } from "@tanstack/react-query";
import { historyChains, historyDays } from "@/lib/cijene-api/history-days";
import { priceHistoryQuery } from "@/lib/cijene-api/price-history-queries";
import { PeriodOption } from "@/typings/history-period-options";

export function usePriceHistory(ean: string, period: PeriodOption) {
  const query = useQuery(priceHistoryQuery([ean], period));

  const { data, chains } = useMemo(() => {
    const days = query.data ? historyDays(query.data, ean) : [];

    return { data: days, chains: historyChains(days) };
  }, [query.data, ean]);

  // A failed refetch keeps its last answer.
  return {
    data,
    chains,
    isLoading: query.isLoading,
    isError: query.isError && query.data === undefined,
  };
}
