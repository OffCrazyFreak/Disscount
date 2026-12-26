import { PRICE_HISTORY_MAX_EANS } from "@/constants/price-history";
import { historyChains, IHistoryDay } from "@/lib/cijene-api/history-days";

/** The list's products in pages the history call accepts. */
export function historyPages(eans: string[]): string[][] {
  const pages: string[][] = [];

  for (let start = 0; start < eans.length; start += PRICE_HISTORY_MAX_EANS) {
    pages.push(eans.slice(start, start + PRICE_HISTORY_MAX_EANS));
  }

  return pages;
}

export function getAvailableChains(
  daysByEan: Record<string, IHistoryDay[]>,
): string[] {
  return [
    ...new Set(Object.values(daysByEan).flatMap((days) => historyChains(days))),
  ];
}
