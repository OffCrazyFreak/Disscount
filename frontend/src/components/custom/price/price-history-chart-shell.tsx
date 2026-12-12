"use client";

import { ReactElement, ReactNode } from "react";
import { useLocale } from "next-intl";
import {
  type AxisDomain,
  CartesianGrid,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
} from "@/components/ui/chart";
import { ChartDataPoint } from "@/typings/chart-data";
import { useTouchTooltipDismiss } from "@/hooks/gestures/use-touch-tooltip-dismiss";
import { formatPrice } from "@/utils/price/price";
import { formatDate, formatDayMonth } from "@/utils/format/strings";

interface IPriceHistoryChartShellProps {
  chartData: ChartDataPoint[];
  chartConfig: ChartConfig;
  yAxisTicks: number[];
  tooltipContent: ReactElement;
  children: ReactNode;
}

// Ticks outside a data-based domain fall off the plot, and Recharts then hides a neighbouring label.
function yAxisDomain(ticks: number[]): AxisDomain {
  if (ticks.length >= 2) {
    return [ticks[0], ticks[ticks.length - 1]];
  }

  return ([dataMin, dataMax]) => [dataMin * 0.95, dataMax * 1.05];
}

export default function PriceHistoryChartShell({
  chartData,
  chartConfig,
  yAxisTicks,
  tooltipContent,
  children,
}: IPriceHistoryChartShellProps) {
  const locale = useLocale();
  const { tooltipActive, touchHandlers } = useTouchTooltipDismiss();

  return (
    <ChartContainer config={chartConfig} {...touchHandlers}>
      <LineChart accessibilityLayer data={chartData}>
        <CartesianGrid vertical={true} />

        <XAxis
          dataKey="date"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          tickFormatter={(value) => formatDayMonth(String(value), locale)}
        />

        <YAxis
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          tickFormatter={(value) => formatPrice(Number(value), locale)}
          domain={yAxisDomain(yAxisTicks)}
          ticks={yAxisTicks}
        />

        <ChartTooltip
          active={tooltipActive}
          cursor={true}
          labelFormatter={(value) => formatDate(String(value), locale)}
          content={tooltipContent}
        />

        {children}
      </LineChart>
    </ChartContainer>
  );
}
