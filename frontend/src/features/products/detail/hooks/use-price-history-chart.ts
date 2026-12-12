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

function meanPrice(day: IHistoryDay, chains: string[]): number {
  return (
    chains.reduce((sum, chain) => sum + day.chains[chain].price, 0) /
    chains.length
  );
}

// Only chains priced on both the first and the last priced day, so a chain joining or missing moves nothing.
function priceChangeAcross(days: IHistoryDay[]) {
  const priced = days.filter((day) => Object.keys(day.chains).length > 0);
  const first = priced[0];
  const last = priced.at(-1);

  if (!first || !last) return null;

  const common = Object.keys(first.chains).filter(
    (chain) => last.chains[chain],
  );

  if (common.length === 0) return null;

  return calculatePriceChange(
    meanPrice(last, common),
    meanPrice(first, common),
  );
}

export function usePriceHistoryChart(product: ProductResponse) {
  const { accountUser } = useUser();
  // Read through the store, not lazily: the open section is in the server HTML, which has only defaults.
  const saved = useProductPreferences(product.ean);

  const isOffered = product.chains.length > 0;
  // A stored period may no longer exist, such as the old one week; a product no longer sold may have no recent days.
  const period = toPeriodOption(
    saved.period ?? (isOffered ? undefined : "ALL"),
  );

  const {
    data: priceHistoryData,
    chains: priceHistoryChains,
    isLoading: historyLoading,
    isError: historyError,
  } = usePriceHistory(product.ean, period);

  const availableChains = isOffered
    ? product.chains.map((chain) => chain.chain)
    : priceHistoryChains;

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
    period,
    chains: savedChains
      ? savedChains.length > 0
        ? savedChains
        : availableChains
      : preferredChains.length > 0
        ? preferredChains
        : availableChains,
  };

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
