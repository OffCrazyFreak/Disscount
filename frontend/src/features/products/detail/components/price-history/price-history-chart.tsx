"use client";

import { useMemo, memo } from "react";
import { Line } from "recharts";
import { useLocale, useTranslations } from "next-intl";
import { ChartConfig, ChartTooltipContent } from "@/components/ui/chart";
import { getChainLabel } from "@/utils/format/labels";
import { formatPrice } from "@/utils/price/price";
import { useUser } from "@/context/user-context";
import { IHistoryDay } from "@/lib/cijene-api/history-days";
import { ChartDataPoint } from "@/typings/chart-data";
import PriceHistoryChartShell from "@/components/custom/price/price-history-chart-shell";
import {
  stepLineProps,
  storesKey,
} from "@/components/custom/price/price-history-lines";

const AVERAGE_KEY = "_average";

interface IPriceHistoryChartProps {
  priceHistoryData: IHistoryDay[];
  priceHistoryChains: string[];
  selectedChains: string[];
}

const PriceHistoryChart = memo(function PriceHistoryChart({
  priceHistoryData,
  priceHistoryChains,
  selectedChains,
}: IPriceHistoryChartProps) {
  const t = useTranslations("productDetail.priceHistory");
  const locale = useLocale();
  const { accountUser } = useUser();

  const pinnedStoreIds = useMemo(
    () => accountUser?.pinnedStores?.map((store) => store.storeApiId) || [],
    [accountUser?.pinnedStores],
  );

  const chainsToDisplay = useMemo(() => {
    const intersection = priceHistoryChains.filter((chain) =>
      selectedChains.includes(chain),
    );

    if (intersection.length === 0 || !selectedChains?.length) {
      return priceHistoryChains.length > 0 ? priceHistoryChains : [];
    }

    return intersection;
  }, [priceHistoryChains, selectedChains]);

  const chartData = useMemo(() => {
    return priceHistoryData.map((day): ChartDataPoint => {
      const chartPoint: ChartDataPoint = { date: day.date };
      const prices: number[] = [];

      Object.entries(day.chains).forEach(([chain, { price, stores }]) => {
        chartPoint[chain] = price;
        chartPoint[storesKey(chain)] = stores;

        if (chainsToDisplay.includes(chain)) {
          prices.push(price);
        }
      });

      if (prices.length > 0) {
        const avgOfSelected =
          prices.reduce((sum, price) => sum + price, 0) / prices.length;
        chartPoint[AVERAGE_KEY] = parseFloat(avgOfSelected.toFixed(2));
      }

      return chartPoint;
    });
  }, [priceHistoryData, chainsToDisplay]);

  const chartConfig = useMemo(() => {
    const cfg: ChartConfig = {};
    priceHistoryChains.forEach((chain) => {
      cfg[chain] = { label: getChainLabel(chain) };
    });
    cfg[AVERAGE_KEY] = { label: t("average") };
    return cfg;
  }, [priceHistoryChains, t]);

  const yAxisTicks = useMemo(() => {
    const padding = 0.05;
    const selectedValues = chartData.flatMap((d) =>
      Object.entries(d)
        .filter(([k]) => chainsToDisplay.includes(k))
        .map(([, v]) => (typeof v === "number" ? v : 0)),
    );
    const hasValues = chartData.length > 0 && chainsToDisplay.length > 0;
    const paddedMin = hasValues
      ? Math.min(...selectedValues) * (1 - padding)
      : 0;
    const paddedMax = hasValues
      ? Math.max(...selectedValues) * (1 + padding)
      : 1;

    const ticks = [];
    const step = 0.25;
    const start = Math.floor(paddedMin / step) * step;
    const end = Math.ceil(paddedMax / step) * step;

    for (let i = start; i <= end; i += step) {
      ticks.push(parseFloat(i.toFixed(2)));
    }
    return ticks;
  }, [chartData, chainsToDisplay]);

  const recordedDays = chartData.filter((point) =>
    chainsToDisplay.some((chain) => typeof point[chain] === "number"),
  ).length;

  return (
    <>
      <PriceHistoryChartShell
        chartData={chartData}
        chartConfig={chartConfig}
        yAxisTicks={yAxisTicks}
        tooltipContent={
          <ChartTooltipContent
            pinnedStoreIds={pinnedStoreIds}
            valueFormatter={(value, item) => {
              const stores = item.payload?.[storesKey(String(item.dataKey))];

              return typeof stores === "number"
                ? t("chainPrice", { price: formatPrice(value, locale), stores })
                : formatPrice(value, locale);
            }}
          />
        }
      >
        {chainsToDisplay.map((chainCode, index) => {
          const isPinned = pinnedStoreIds.includes(chainCode);

          return (
            <Line
              key={chainCode}
              dataKey={chainCode}
              {...stepLineProps(chartData, chainCode)}
              stroke={`var(--chart-${(index % 13) + 1})`}
              strokeWidth={pinnedStoreIds.length === 0 || isPinned ? 2 : 0.4}
            />
          );
        })}

        <Line
          key={AVERAGE_KEY}
          dataKey={AVERAGE_KEY}
          {...stepLineProps(chartData, AVERAGE_KEY)}
          stroke="#999"
          strokeWidth={1}
          strokeDasharray="5 5"
        />
      </PriceHistoryChartShell>

      <p className="text-muted-foreground text-xs">
        {t("caption", { recorded: recordedDays, days: chartData.length })}
      </p>
    </>
  );
});

export default PriceHistoryChart;
