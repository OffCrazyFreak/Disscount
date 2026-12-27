import { sanitizeCoordinates } from "../../../croatia-bounds.js";
import { fetchText } from "../../../http.js";
import type {
  IDatedRanges,
  IHoursRecord,
  IHoursSource,
} from "../../hours-source-types.js";
import {
  dayIndex,
  parseDayText,
  plainText,
  weekFromLabelled,
} from "../../parse/hours-text.js";
import { addDays, isoWeekday, zagrebClock } from "../../zagreb-clock.js";

const FINDER = "https://bipa.hr/poslovnice/";

function datedRow(
  label: string,
  value: string,
  today: string,
): IDatedRanges | null {
  const match = /^(\p{L}+)\s*\((\d{2})\.(\d{2})\.\)$/u.exec(label);
  const ranges = match && parseDayText(value);
  if (!match || !ranges) return null;

  const [, weekday, day, month] = match;
  const limit = addDays(today, 14);
  for (let date = addDays(today, -7); date <= limit; date = addDays(date, 1)) {
    if (
      date.slice(5) === `${month}-${day}` &&
      isoWeekday(date) === dayIndex(weekday!)
    ) {
      return { date, ranges };
    }
  }
  return null;
}

function storeFrom(card: string, today: string): IHoursRecord | null {
  const point = sanitizeCoordinates(
    Number(/\bdata-lat="([^"]+)"/.exec(card)?.[1]),
    Number(/\bdata-lng="([^"]+)"/.exec(card)?.[1]),
  );
  const address = /<address\b[^>]*>([\s\S]*?)<\/address>/i.exec(card)?.[1];
  const parts = address?.split(/<br\s*\/?>/i).map(plainText);
  if (!point || parts?.length !== 2 || !parts[0]) return null;

  const place = /^(\d{5})\s+(.+)$/.exec(parts[1]!);
  const recurring: [string, string][] = [];
  const dated: IDatedRanges[] = [];
  const rows = card.matchAll(
    /<li\b[^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>([\s\S]*?)<\/li>/gi,
  );
  for (const [, rawLabel, rawValue] of rows) {
    const label = plainText(rawLabel!).replace(/:\s*$/, "");
    const value = plainText(rawValue!);
    if (label.includes("(")) {
      const exception = datedRow(label, value, today);
      if (exception) dated.push(exception);
    } else {
      recurring.push([label, value]);
    }
  }

  const weekly = weekFromLabelled(recurring);
  weekly[6] = null;
  if (!weekly.some((day) => day !== null)) return null;
  return {
    ...point,
    address: parts[0],
    city: place?.[2] ?? parts[1],
    zipcode: place?.[1],
    hours: { weekly, dated },
  };
}

export const bipaHoursSource: IHoursSource = {
  chain: "bipa",
  explicitDatedHours: true,
  async fetchHours(signal) {
    const page = await fetchText(FINDER, signal);
    const today = zagrebClock(new Date()).date;
    const cards = page.matchAll(
      /<div\b[^>]*class="entry-list__entries-col[^"\n]*\bmarker"[^>]*>[\s\S]*?<\/article>/gi,
    );
    return Array.from(cards).flatMap(([card]) => {
      const record = storeFrom(card!, today);
      return record ? [record] : [];
    });
  },
};
