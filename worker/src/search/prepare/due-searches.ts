import { zagrebClock } from "../../stores/hours/zagreb-clock.js";
import { EVERYDAY_SEARCHES, LIKELY_SEARCHES } from "./likely-searches.js";
import type { Prepared } from "./prepared-state.js";

// The day's last regular prices are in by then, and usually stay until the next morning (dev, 2026-12-15 to 28).
const PRICES_SETTLE_AT = 16 * 60;

/** The everyday words after every rebuild, the rest once a day (owner, 2026-12-28: "200 always, rest once"). */
export function dueSearches(last: Prepared, version: string, now: Date) {
  const { date: today, minutes } = zagrebClock(now);
  const isWholeListDue =
    last.wholeListOn !== today && minutes >= PRICES_SETTLE_AT;

  return {
    ready: last.version === version ? last.ready : 0,
    until: isWholeListDue ? LIKELY_SEARCHES.length : EVERYDAY_SEARCHES,
    wholeListOn: isWholeListDue ? today : last.wholeListOn,
  };
}
