import type { ChartConfig } from "@/components/ui/chart";
import { ChartDataPoint } from "@/typings/chart-data";
import { IHistoryDay } from "@/lib/cijene-api/history-days";
import { ShoppingListItemDto } from "@/lib/api/types";
import { isCatalogItem } from "@/features/shopping-lists/utils/catalog-items";

// Per day, each product's mean price over the selected chains that had one.
export function buildChartData(
  daysByEan: Record<string, IHistoryDay[]>,
  eans: string[],
  selectedChains: string[],
): ChartDataPoint[] {
  const dateMap = new Map<string, ChartDataPoint>();

  eans.forEach((ean) => {
    (daysByEan[ean] ?? []).forEach((day) => {
      if (!dateMap.has(day.date)) {
        dateMap.set(day.date, { date: day.date });
      }

      const prices = selectedChains.flatMap((chain) =>
        day.chains[chain] ? [day.chains[chain].price] : [],
      );

      if (prices.length === 0) return;

      const averagePrice =
        prices.reduce((sum, price) => sum + price, 0) / prices.length;
      dateMap.get(day.date)![ean] = parseFloat(averagePrice.toFixed(2));
    });
  });

  return Array.from(dateMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date),
  );
}

export function buildChartConfig(
  items: ShoppingListItemDto[] | undefined,
): ChartConfig {
  const cfg: ChartConfig = {};

  items?.filter(isCatalogItem).forEach((item) => {
    const label = item.brand ? `${item.brand} ${item.name}` : item.name;
    cfg[item.ean] = { label };
  });

  return cfg;
}
