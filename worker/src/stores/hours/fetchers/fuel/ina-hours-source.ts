import { z } from "zod";

import { log } from "../../../../log.js";
import { sanitizeCoordinates } from "../../../croatia-bounds.js";
import { delay, fetchText } from "../../../http.js";
import type {
  IDatedRanges,
  IHoursRecord,
  IHoursSource,
  IParsedHours,
} from "../../hours-source-types.js";
import {
  emptyWeek,
  fold,
  parseDayText,
  plainText,
} from "../../parse/hours-text.js";

import { matchHours } from "../../sync/match-hours.js";

const FINDER = "https://www.ina.hr/trazilica-benzinskih-postaja/";
const STATION = /^https:\/\/www\.ina\.hr\/station\/[\w%-]+\/$/;
const storeSchema = z.object({
  address: z.string().min(1),
  city: z.string().min(1),
  lat: z.coerce.number(),
  lng: z.coerce.number(),
  url: z.string().regex(STATION),
});

function ranges(text: string) {
  if (/^non\s*-?\s*stop$/i.test(text))
    return [{ opens: "00:00", closes: "24:00" }];
  return parseDayText(
    text.replace(/(?<=\d)\s+(?=\d{1,2}\s*[-\u2013])/g, " / "),
  );
}

function datedHours(cell: string): IDatedRanges[] {
  return cell.split(/,\s*(?=\d{1,2}\.)/).flatMap((line) => {
    const parts = /^(\d{1,2})\.(\d{1,2})\.(\d{4})\.\s*(.+)$/.exec(line);
    if (!parts) return [];
    const [, day, month, year, value] = parts;
    const date = `${year}-${month!.padStart(2, "0")}-${day!.padStart(2, "0")}`;
    const intervals = ranges(value!);
    return intervals && z.iso.date().safeParse(date).success
      ? [{ date, ranges: intervals }]
      : [];
  });
}

function stationHolidays(schedule: string[][]): IDatedRanges[] {
  const holidaysByDate = new Map<string, IDatedRanges | null>();
  for (const [, , , , holidays = ""] of schedule) {
    for (const day of datedHours(holidays)) {
      const existing = holidaysByDate.get(day.date);
      if (existing === undefined) holidaysByDate.set(day.date, day);
      else if (JSON.stringify(existing?.ranges) !== JSON.stringify(day.ranges))
        holidaysByDate.set(day.date, null);
    }
  }
  return [...holidaysByDate.values()].filter((day) => day !== null);
}

function stationHours(page: string): IParsedHours | null {
  const station =
    /<section\b[^>]*class="station\b[^>]*>([\s\S]*?)<\/section>/i.exec(
      page,
    )?.[1];
  const table =
    station && /<table\b[^>]*>([\s\S]*?)<\/table>/i.exec(station)?.[1];
  if (!table) return null;

  const rows = Array.from(
    table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi),
    ([, row]) =>
      Array.from(
        row!.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi),
        ([, cell]) => plainText(cell!),
      ),
  );
  const [heading, ...schedule] = rows;
  if (
    heading?.slice(0, 5).map(fold).join("|") !==
    "radno vrijeme|radni dan|subota|nedjelja|blagdani"
  )
    return null;

  const row = schedule.find(([label = ""]) => fold(label) === "redovno");
  const [, workdays = "", saturday = ""] = row ?? [];
  const weekly = emptyWeek();
  weekly.fill(ranges(workdays), 0, 5);
  weekly[5] = ranges(saturday);
  const dated = stationHolidays(schedule);
  return weekly.some((day) => day && day.length > 0) || dated.length > 0
    ? { weekly, dated, sundays: "weekly" }
    : null;
}

export const inaHoursSource: IHoursSource = {
  chain: "ina",
  async fetchHours(signal, _codes, targets = []) {
    if (targets.length === 0) return [];
    const finder = await fetchText(FINDER, signal);
    const list = /\bstations="(\[\{&quot;[\s\S]*?\])"/.exec(finder)?.[1];
    if (!list)
      throw new Error("INA store finder did not contain its station list");
    const rawStores = z
      .array(z.unknown())
      .parse(JSON.parse(list.replace(/&quot;/g, '"').replace(/&amp;/g, "&")));
    const stations = rawStores.flatMap((raw) => {
      const store = storeSchema.safeParse(raw);
      if (!store.success) return [];
      const { address, city, lat, lng, url: pageUrl } = store.data;
      const point = sanitizeCoordinates(lat, lng);
      return point ? [{ address, city, ...point, pageUrl }] : [];
    });
    const matched = matchHours("ina", stations, targets);
    const hoursByPage = new Map<string, IParsedHours | null>();
    for (const pageUrl of new Set(
      matched.map(({ record }) => record.pageUrl),
    )) {
      await delay(1_000, signal);
      try {
        hoursByPage.set(
          pageUrl,
          stationHours(await fetchText(pageUrl, signal)),
        );
      } catch (error) {
        log.warn("ina hours page failed", { pageUrl, error: String(error) });
      }
    }
    return matched.flatMap(({ code, record }): IHoursRecord[] => {
      const hours = hoursByPage.get(record.pageUrl);
      return hours ? [{ ...record, code, hours }] : [];
    });
  },
};
