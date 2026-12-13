import type { IParsedHours } from "../hours-source-types.js";
import { groceryStoreIn, weeklyOf } from "../parse/grocery-store-json-ld.js";

const SUNDAY = 6;

/**
 * The page's JSON-LD names Sunday for every store, while the store list says `openSunday: false` for all 42 and the chain's
 * working Sunday page lists 17 open on 13.12.2026., so a Sunday comes from that page (`eurospin-sundays.ts`), never the template.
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
