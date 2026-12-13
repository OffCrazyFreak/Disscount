import type { IParsedHours } from "../hours-source-types.js";
import { groceryStoreIn, weeklyOf } from "../parse/grocery-store-json-ld.js";

const SUNDAY = 6;

/**
 * The page's JSON-LD names Sunday for every store (07:00 to 21:00 for Duga Resa, 2026-12-13), while the store list says
 * `openSunday: false` and the chain's working Sunday page leaves Duga Resa out, so Sunday counts only when the list says open.
 */
export function parseEurospinPage(
  html: string,
  openSunday: boolean,
): IParsedHours | undefined {
  const store = groceryStoreIn(html);

  if (!store || store.openingHoursSpecification.length === 0) return undefined;

  const weekly: IParsedHours["weekly"] = weeklyOf(
    store.openingHoursSpecification,
  );

  // A page that names no Sunday says nothing about it, rather than closed.
  const namesSunday = store.openingHoursSpecification.some((spec) =>
    [spec.dayOfWeek ?? []].flat().some((day) => /sunday$/i.test(day)),
  );

  if (!openSunday || !namesSunday) weekly[SUNDAY] = null;

  return {
    weekly,
    dated: [],
    sundays: openSunday && namesSunday ? "weekly" : "dated",
  };
}
