import { addDays } from "@/lib/store-hours/zagreb-clock";
import { PeriodOption } from "@/typings/history-period-options";

// The first cijene.dev archive; our own history starts there (plan #774, step 4).
export const PRICE_ARCHIVE_START = "2025-05-15";

// The backend answers at most 100 products per call, so a longer list asks in pages.
export const PRICE_HISTORY_MAX_EANS = 100;

// Owner, 2026-12-07: "3M (Recommended)"; a period the user picked still wins.
export const DEFAULT_PERIOD: PeriodOption = "3M";

const PERIOD_DAYS: Record<PeriodOption, number | null> = {
  "1M": 30,
  "3M": 90,
  "1Y": 365,
  ALL: null,
};

export const PERIODS = Object.keys(PERIOD_DAYS) as PeriodOption[];

// A stored choice can be one that no longer exists, such as the old one week.
export function toPeriodOption(
  value: unknown,
  fallback: PeriodOption = DEFAULT_PERIOD,
): PeriodOption {
  return PERIODS.includes(value as PeriodOption)
    ? (value as PeriodOption)
    : fallback;
}

/** The period's first Zagreb day, never before the first archive. */
export function periodStart(period: PeriodOption, today: string): string {
  const days = PERIOD_DAYS[period];
  const start = days === null ? PRICE_ARCHIVE_START : addDays(today, 1 - days);

  return start < PRICE_ARCHIVE_START ? PRICE_ARCHIVE_START : start;
}
