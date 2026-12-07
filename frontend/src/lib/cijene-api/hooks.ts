import { useStoreDirectory } from "@/lib/api/store-directory";
import { ProductResponse } from "@/lib/cijene-api/schemas";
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

import { useQueries } from "@tanstack/react-query";
import { HistoryDataPoint } from "@/lib/cijene-api/history-data-point";
import { buildDateWindow } from "@/utils/format/date";
import { zagrebClock } from "@/lib/store-hours/zagreb-clock";
import { PRICE_ARCHIVE_START } from "@/constants/price-history";
import { priceHistoryQueries } from "@/lib/cijene-api/price-history-queries";

interface IUsePriceHistoryArgs {
  ean: string;
  /** Days back including today; -1 means all history, capped at 2025-05-16. */
  days?: number;
}

export function usePriceHistory({ ean, days = 7 }: IUsePriceHistoryArgs) {
  "use no memo";
  // The compiler caches `new Date()`, so a tab open past Zagreb midnight would keep yesterday without the opt-out.
  const today = zagrebClock(new Date()).date;
  const dates = useMemo(
    () => buildDateWindow(days, PRICE_ARCHIVE_START, today),
    [days, today],
  );

  const queries = useQueries({
    queries: priceHistoryQueries(ean, dates),
  });

  const isLoading = queries.some((q) => q.isLoading);
  // Only a day with nothing cached is missing; a failed refetch keeps its last answer.
  const isError = queries.some((q) => q.isError && q.data === undefined);

  const { data, chains } = useMemo(() => {
    const chainSet = new Set<string>();

    const rows: HistoryDataPoint[] = dates.flatMap((date, idx) => {
      const product = queries[idx]?.data as ProductResponse | undefined;

      if (product?.chains) {
        product.chains.forEach((c) => {
          chainSet.add(c.chain);
        });
      }

      return product ? [{ date, product }] : [];
    });

    return { data: rows, chains: Array.from(chainSet) };
  }, [queries, dates]);

  return { data, chains, isLoading, isError };
}
