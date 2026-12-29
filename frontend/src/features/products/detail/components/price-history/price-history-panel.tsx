import { useEffect } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import { IHistoryDay } from "@/lib/cijene-api/history-days";

function loadPriceHistoryChart() {
  return import("@/features/products/detail/components/price-history/price-history-chart");
}

// Lazy so recharts stays out of the first load; the placeholder has the chart's aspect-video size.
const PriceHistoryChart = dynamic(loadPriceHistoryChart, {
  ssr: false,
  loading: () => <div className="aspect-video" />,
});

interface IPriceHistoryPanelProps {
  historyLoading: boolean;
  hasHistoryFailed: boolean;
  priceHistoryData: IHistoryDay[];
  priceHistoryChains: string[];
  selectedChains: string[];
}

export default function PriceHistoryPanel({
  historyLoading,
  hasHistoryFailed,
  priceHistoryData,
  priceHistoryChains,
  selectedChains,
}: IPriceHistoryPanelProps) {
  const t = useTranslations("productDetail.priceHistory");

  // Fetch the chart code while the history is still loading, not after it.
  useEffect(() => {
    // A failed preload is reported when the chart itself renders.
    loadPriceHistoryChart().catch(() => {});
  }, []);

  if (historyLoading) {
    return (
      <div className="grid place-items-center">
        <BlockLoadingSpinner />
      </div>
    );
  }

  if (hasHistoryFailed) return <LoadFailedLine className="py-8" />;

  if (priceHistoryChains.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-gray-600">{t("empty")}</p>
      </div>
    );
  }

  return (
    <PriceHistoryChart
      priceHistoryData={priceHistoryData}
      priceHistoryChains={priceHistoryChains}
      selectedChains={selectedChains}
    />
  );
}
