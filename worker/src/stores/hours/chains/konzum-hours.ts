import { z } from "zod";

import type { TimeRangeDto } from "../hours-source-types.js";
import type { IDatedRanges, IParsedHours } from "../hours-source-types.js";
import { croatianHolidaysBetween } from "../croatian-holidays.js";
import { dayIndex, emptyWeek } from "../parse/hours-text.js";
import { addDays, isoWeekday } from "../zagreb-clock.js";

const daySchema = z.object({
  name: z.string(),
  from_hour: z.string().nullable(),
  to_hour: z.string().nullable(),
});

function rangesOf(day: z.infer<typeof daySchema>): TimeRangeDto[] {
  const opens = day.from_hour?.slice(11, 16);
  const closes = day.to_hour?.slice(11, 16);

  return opens && closes && opens !== closes ? [{ opens, closes }] : [];
}

// A closed day carries no timestamp, so its date comes from its place in the run of consecutive days.
function firstDate(days: z.infer<typeof daySchema>[], today: string) {
  const anchor = days.findIndex((day) => day.from_hour);

  if (anchor !== -1) {
    return addDays(days[anchor]!.from_hour!.slice(0, 10), -anchor);
  }

  return dayIndex(days[0]?.name ?? "") === isoWeekday(today) ? today : null;
}

/** Konzum publishes ten dated days. Only regular days can inform the template. */
export function parseKonzumHours(
  workHours: string,
  today: string,
): IParsedHours | undefined {
  let raw: unknown;

  try {
    raw = JSON.parse(workHours);
  } catch {
    return undefined;
  }

  const days = z.array(daySchema).safeParse(raw);
  const start = days.success ? firstDate(days.data, today) : null;

  if (!days.success || !start) return undefined;

  const weekly = emptyWeek();
  const dated: IDatedRanges[] = days.data.map((day, index) => ({
    date: addDays(start, index),
    ranges: rangesOf(day),
  }));

  const holidays = new Set(
    croatianHolidaysBetween(start, addDays(start, dated.length - 1)),
  );
  for (const day of dated) {
    if (holidays.has(day.date)) continue;
    const weekday = isoWeekday(day.date);

    if (!weekly[weekday]?.length) weekly[weekday] = day.ranges;
  }

  return { weekly, dated };
}
