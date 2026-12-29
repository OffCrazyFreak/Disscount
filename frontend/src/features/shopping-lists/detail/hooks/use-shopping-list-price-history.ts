import { catalogEans } from "@/features/shopping-lists/utils/catalog-items";
import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";
import { ShoppingListDto } from "@/lib/api/types";
import { PeriodOption } from "@/typings/history-period-options";
import { priceHistoryQuery } from "@/lib/cijene-api/price-history-queries";
import { historyDays, IHistoryDay } from "@/lib/cijene-api/history-days";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import { useUser } from "@/context/user-context";
import { usePriceHistoryChains } from "@/features/shopping-lists/detail/hooks/use-price-history-chains";
import {
  getAvailableChains,
  historyPages,
} from "@/features/shopping-lists/detail/utils/price-history/price-history-series";
import {
  buildChartData,
  buildChartConfig,
} from "@/features/shopping-lists/detail/utils/price-history/price-history-chart-data";
import { calculateYAxisTicks } from "@/features/shopping-lists/detail/utils/price-history/price-history-axis";
import { calculateTotalPriceChange } from "@/features/shopping-lists/detail/utils/price-history/price-history-totals";

export function useShoppingListPriceHistory(
  shoppingList: ShoppingListDto,
  period: PeriodOption,
) {
  const { accountUser } = useUser();

  const eans = useMemo(
    () => catalogEans(shoppingList.items),
    [shoppingList.items],
  );
  const pages = useMemo(() => historyPages(eans), [eans]);

  const queries = useQueries({
    queries: pages.map((page) => priceHistoryQuery(page, period)),
  });

  const isLoading = queries.some((q) => q.isLoading);
  // Only a page with nothing cached is missing; a failed refetch keeps its last answer.
  const hasFailed = queries.some(hasLoadFailed);
  const areChainsReady = queries.every((q) => q.isSuccess || q.isError);

  const daysByEan = useMemo(() => {
    const result: Record<string, IHistoryDay[]> = {};

    pages.forEach((page, index) => {
      const history = queries[index]?.data;

      page.forEach((ean) => {
        result[ean] = history ? historyDays(history, ean) : [];
      });
    });

    return result;
  }, [queries, pages]);

  const availableChains = useMemo(
    () => getAvailableChains(daysByEan),
    [daysByEan],
  );

  const pinnedStoreIds = useMemo(
    () => accountUser?.pinnedStores?.map((store) => store.storeApiId) || [],
    [accountUser?.pinnedStores],
  );

  const { selectedChains, handleChainsChange } = usePriceHistoryChains(
    shoppingList.id,
    availableChains,
    pinnedStoreIds,
    areChainsReady,
  );

  const chartData = useMemo(
    () => buildChartData(daysByEan, eans, selectedChains),
    [daysByEan, eans, selectedChains],
  );

  const chartConfig = useMemo(
    () => buildChartConfig(shoppingList.items),
    [shoppingList.items],
  );

  const yAxisTicks = useMemo(() => calculateYAxisTicks(chartData), [chartData]);

  const priceChange = useMemo(
    // A sum missing some products would show a change that never happened.
    () =>
      isLoading || hasFailed
        ? null
        : calculateTotalPriceChange(chartData, eans),
    [isLoading, hasFailed, chartData, eans],
  );

  return {
    eans,
    availableChains,
    selectedChains,
    handleChainsChange,
    chartData,
    chartConfig,
    yAxisTicks,
    isLoading,
    hasFailed,
    priceChange,
  };
}
