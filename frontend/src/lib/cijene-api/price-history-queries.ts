import { queryOptions } from "@tanstack/react-query";

import { periodStart } from "@/constants/price-history";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { rebuildForRead } from "@/lib/cijene-api/price-rebuild";
import { getPriceHistory } from "@/lib/cijene-api/queries";
import { zagrebClock } from "@/lib/store-hours/zagreb-clock";
import { PeriodOption } from "@/typings/history-period-options";

// Prices change at most every half hour, when the worker imports a new archive version.
const HISTORY_STALE_MS = 30 * 60 * 1000;

// Product and list charts build their queries here, so the same set of products and period shares one entry.
export function priceHistoryQuery(eans: string[], period: PeriodOption) {
  const sorted = [...eans].sort();

  return queryOptions({
    queryKey: CIJENE_QUERY_KEYS.priceHistory(sorted, period),
    queryFn: ({ client }) =>
      getPriceHistory(
        sorted,
        periodStart(period, zagrebClock(new Date()).date),
        rebuildForRead(client),
      ),
    enabled: eans.length > 0,
    staleTime: HISTORY_STALE_MS,
  });
}
