import { z } from "zod";

import { sanitizeCoordinates } from "../../../croatia-bounds.js";
import { fetchText } from "../../../http.js";
import { hoursWindow } from "../../compact/merge-store-hours.js";
import type {
  IHoursRecord,
  IHoursSource,
  IParsedHours,
} from "../../hours-source-types.js";
import {
  comingSunday,
  emptyWeek,
  parseDayText,
  plainText,
} from "../../parse/hours-text.js";
import {
  addDays,
  isoWeekday,
  SUNDAY,
  zagrebClock,
} from "../../zagreb-clock.js";

const FINDER = "https://www.pet-centar.hr/pages/lokacije";
const interval = z.object({
  open: z.string().optional(),
  close: z.string().optional(),
});
const sundaySchema = z.object({
  default_sunday_hours: interval.nullish(),
  working_sundays: z.array(interval.extend({ date: z.iso.date() })).optional(),
});

// The locator embeds JavaScript objects with JSON string fields. Read those fields without executing the script.
function field(record: string, key: string): string | null {
  const literal = new RegExp(
    `^\\s*${key}:\\s*("(?:[^"\\\\]|\\\\.)*")`,
    "m",
  ).exec(record)?.[1];
  if (!literal) return null;
  try {
    return JSON.parse(literal) as string;
  } catch {
    return null;
  }
}

function sundayCalendar(
  record: string,
  today: string,
  ordinarilyClosed: boolean,
): Pick<IParsedHours, "dated" | "withdrawnDates"> {
  const inline = /^\s*data:\s*(\{[^\r\n]*\})\s*,?$/m.exec(record)?.[1];
  if (!inline) return { dated: [] };

  try {
    const parsed = sundaySchema.safeParse(JSON.parse(inline));
    if (!parsed.success) return { dated: [] };
    const { working_sundays: sundays, default_sunday_hours: fallback } =
      parsed.data;
    if (!sundays) return { dated: [] };
    const listed = new Set(sundays.map(({ date }) => date));
    const years = new Set(sundays.map(({ date }) => date.slice(0, 4)));
    const dated = sundays.flatMap(({ date, open, close }) => {
      const opens = open ?? fallback?.open;
      const closes = close ?? fallback?.close;
      const ranges = opens && closes && parseDayText(`${opens}-${closes}`);
      return ranges &&
        ranges.length > 0 &&
        date >= today &&
        isoWeekday(date) === SUNDAY
        ? [{ date, ranges }]
        : [];
    });
    const closureLimit = addDays(today, 14);
    const { to } = hoursWindow(today);
    const withdrawnDates: string[] = [];
    for (let date = comingSunday(today); date <= to; date = addDays(date, 7)) {
      if (listed.has(date)) continue;

      const covered = sundays.length === 0 || years.has(date.slice(0, 4));
      if (ordinarilyClosed && covered && date <= closureLimit) {
        dated.push({ date, ranges: [] });
      } else {
        // A replaced calendar can withdraw an opening even beyond its stated year.
        withdrawnDates.push(date);
      }
    }
    return { dated, withdrawnDates };
  } catch {
    return { dated: [] };
  }
}

function parseStore(row: string, today: string): IHoursRecord | null {
  const address = field(row, "address");
  const text = field(row, "radnoVreme");
  const coords =
    /\blocation:\s*\{\s*lat:\s*([\d.]+),\s*lng:\s*([\d.]+)\s*\}/.exec(row);
  const point =
    coords && sanitizeCoordinates(Number(coords[1]), Number(coords[2]));
  if (!point || !address || !text) return null;

  const visible = plainText(text);
  const regular =
    /\bponedjeljak\s*[-\u2013]\s*subota\s*([^,;.]+?)(?:\s*h\b|[,;.]|$)/i.exec(
      visible,
    )?.[1];
  const weekday = regular && parseDayText(regular);
  if (!weekday || weekday.length === 0) return null;

  const rawAddress = /^([^,]+),\s*(?:(\d{5}),?\s+)?(.+)$/.exec(address);
  if (!rawAddress) return null;
  const weekly = emptyWeek();
  weekly.fill(weekday, 0, 6);
  const handle = field(row, "handle");
  const pageUrl =
    handle && /^[a-z\d-]+$/.test(handle) ? `${FINDER}/${handle}` : FINDER;
  return {
    ...point,
    address: rawAddress[1]!,
    zipcode: rawAddress[2],
    city: rawAddress[3],
    hours: {
      weekly,
      ...sundayCalendar(row, today, /nedjeljom\s+zatvoreno/i.test(visible)),
    },
    pageUrl,
  };
}

export const petCentarHoursSource: IHoursSource = {
  chain: "petcentar",
  datedInOverlay: true,
  async fetchHours(signal) {
    const page = await fetchText(FINDER, signal);
    const locator = /\bwindow\.stores\s*=\s*\[([\s\S]*?)<\/script>/i.exec(
      page,
    )?.[1];
    if (!locator)
      throw new Error("Pet Centar locator did not contain its store list");
    const today = zagrebClock(new Date()).date;
    return locator.split(/\r?\n\s*\},\s*\{/).flatMap((row) => {
      const record = parseStore(row, today);
      return record ? [record] : [];
    });
  },
};
