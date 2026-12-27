import { z } from "zod";

import { sanitizeCoordinates } from "../../../croatia-bounds.js";
import { fetchText } from "../../../http.js";
import type { IHoursRecord, IHoursSource } from "../../hours-source-types.js";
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

function sundayRows(record: string, today: string, ordinarilyClosed: boolean) {
  const inline = /^\s*data:\s*(\{[^\r\n]*\})\s*,?$/m.exec(record)?.[1];
  if (!inline) return [];

  try {
    const parsed = sundaySchema.safeParse(JSON.parse(inline));
    if (!parsed.success) return [];
    const { working_sundays: sundays, default_sunday_hours: fallback } =
      parsed.data;
    const entries = sundays ?? [];
    const listed = new Set(entries.map(({ date }) => date));
    const years = new Set(entries.map(({ date }) => date.slice(0, 4)));
    const dated = entries.flatMap(({ date, open, close }) => {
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
    // The branch explicitly closes on Sunday except on this published yearly list.
    if (ordinarilyClosed) {
      const limit = addDays(today, 14);
      for (
        let date = comingSunday(today);
        date <= limit;
        date = addDays(date, 7)
      ) {
        if (years.has(date.slice(0, 4)) && !listed.has(date))
          dated.push({ date, ranges: [] });
      }
    }
    return dated;
  } catch {
    return [];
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
      dated: sundayRows(row, today, /nedjeljom\s+zatvoreno/i.test(visible)),
    },
    pageUrl,
  };
}

export const petCentarHoursSource: IHoursSource = {
  chain: "petcentar",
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
