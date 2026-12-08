import { ProductResponse } from "@/lib/cijene-api/schemas";
import { IHistoryDay } from "@/lib/cijene-api/history-days";
import { useUser } from "@/context/user-context";
import {
  updateProductPreferences,
  useProductPreferences,
} from "@/features/products/detail/hooks/use-product-preferences";
import { usePriceHistory } from "@/lib/cijene-api/hooks";
import { PeriodOption } from "@/typings/history-period-options";
import { toPeriodOption } from "@/constants/price-history";
import { calculatePriceChange } from "@/features/products/utils/product-utils";

interface IChartPrefs {
  period: PeriodOption;
  chains: string[];
}

function meanPrice(day: IHistoryDay | undefined): number | null {
  const prices = Object.values(day?.chains ?? {}).map((chain) => chain.price);

  return prices.length > 0
    ? prices.reduce((sum, price) => sum + price, 0) / prices.length
    : null;
}

// The first and last day with any price, so a range that opens before the first file still compares.
function priceChangeAcross(days: IHistoryDay[]) {
  const priced = days.filter((day) => meanPrice(day) !== null);
  const historicalAvgPrice = meanPrice(priced[0]);
  const currentAvgPrice = meanPrice(priced.at(-1));

  if (currentAvgPrice == null || historicalAvgPrice == null) {
    return null;
  }

  return calculatePriceChange(currentAvgPrice, historicalAvgPrice);
}

export function usePriceHistoryChart(product: ProductResponse) {
  const { accountUser } = useUser();
  // Read through the store, not lazily: the open section is in the server HTML, which has only defaults.
  const saved = useProductPreferences(product.ean);

  const availableChains = product.chains.map((chain) => chain.chain);

  const preferredStoreIds =
    accountUser?.pinnedStores?.map((s) => s.storeApiId) || [];
  const preferredChains = availableChains.filter((chain) =>
    preferredStoreIds.includes(chain),
  );

  const savedChains = saved.chains
    ? Array.from(new Set(saved.chains)).filter((chain) =>
        availableChains.includes(chain),
      )
    : null;

  const chartPrefs: IChartPrefs = {
    // A stored period may no longer exist, such as the old one week.
    period: toPeriodOption(saved.period),
    chains: savedChains
      ? savedChains.length > 0
        ? savedChains
        : availableChains
      : preferredChains.length > 0
        ? preferredChains
        : availableChains,
  };

  const {
    data: priceHistoryData,
    chains: priceHistoryChains,
    isLoading: historyLoading,
    isError: historyError,
  } = usePriceHistory(product.ean, chartPrefs.period);

  // Saved on change, not in an effect, and each only its own choice, so picking chains never stores a default period.
  function handlePeriodChange(period: string) {
    updateProductPreferences(product.ean, { period: toPeriodOption(period) });
  }

  function handleChainsChange(chains: string[]) {
    if (chains.length > 0) updateProductPreferences(product.ean, { chains });
  }

  const priceChange = priceChangeAcross(priceHistoryData);

  return {
    chartPrefs,
    priceHistoryData,
    priceHistoryChains,
    historyLoading,
    historyError,
    handlePeriodChange,
    handleChainsChange,
    priceChange,
  };
}
