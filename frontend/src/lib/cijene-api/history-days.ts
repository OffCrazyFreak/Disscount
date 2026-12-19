import type { PriceHistory } from "@/lib/api/schemas";
import { addDays } from "@/lib/store-hours/zagreb-clock";
import { canonicalProductId } from "@/utils/links/product-id";

export interface IChainDayPrice {
  // Euros, as the charts plot them.
  price: number;
  stores: number;
}

export interface IHistoryDay {
  date: string;
  // No chain entry on a missing or partial file, before its first price, or after it stopped selling.
  chains: Record<string, IChainDayPrice>;
}

type ChainPoints = PriceHistory["items"][number]["chains"][number]["points"];

function priceOn(points: ChainPoints, date: string, from: number) {
  let index = from;

  while (index + 1 < points.length && points[index + 1].date <= date) index++;

  return index;
}

/** One entry per day of the answer's range for one product, each chain's price held until it changes. */
export function historyDays(history: PriceHistory, key: string): IHistoryDay[] {
  // The backend answers under the canonical key, which drops a barcode's leading zeros.
  const canonical = canonicalProductId(key);
  const product = history.items.find((item) => item.key === canonical);
  const missing = new Map(
    history.coverage.map((chain) => [chain.chain, new Set(chain.missingDates)]),
  );
  const cursors = new Map<string, number>();
  const days: IHistoryDay[] = [];

  for (let date = history.from; date <= history.to; date = addDays(date, 1)) {
    const chains: Record<string, IChainDayPrice> = {};

    for (const { chain, points } of product?.chains ?? []) {
      if (points.length === 0 || points[0].date > date) continue;

      const index = priceOn(points, date, cursors.get(chain) ?? 0);
      const point = points[index];

      cursors.set(chain, index);

      if (point.avgPrice && !missing.get(chain)?.has(date)) {
        chains[chain] = {
          price: point.avgPrice.amountCents / 100,
          stores: point.stores,
        };
      }
    }

    days.push({ date, chains });
  }

  return days;
}

/** Every chain with a price on any of the days, in first-seen order. */
export function historyChains(days: IHistoryDay[]): string[] {
  return [...new Set(days.flatMap((day) => Object.keys(day.chains)))];
}
