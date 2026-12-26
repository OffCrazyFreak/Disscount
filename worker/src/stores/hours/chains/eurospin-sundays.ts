import {
  addressesMatch,
  cleanUpstreamAddress,
  normalizeCity,
  parseAddress,
} from "../../address-key.js";
import type { IHoursRecord, TimeRangeDto } from "../hours-source-types.js";
import { parseClockRange, plainText } from "../parse/hours-text.js";
import { addDays } from "../zagreb-clock.js";

export interface IEurospinSunday {
  date: string;
  open: { town: string; street: string; ranges: TimeRangeDto[] }[];
  /** Listed stores whose name or hours could not be read; any of them keeps everyone from being marked closed. */
  unread: number;
}

// "Dragi kupci, ovu nedjelju, 13.12., OTVORENE su sljedeće trgovine:"
const HEADING = /nedjelju,?\s*(\d{1,2})\.\s*(\d{1,2})\./i;

// The hours belong to the bold name before them only if no other bold name sits between.
const STORE = /<b>([^<]+)<\/b>((?:(?!<b>)[\s\S])*?)Radno vrijeme:\s*([^<]+)</g;

// The page carries no year; it announces the coming Sunday, so the date nearest today is meant.
function sundayDate(day: number, month: number, today: string): string {
  const year = Number(today.slice(0, 4));
  const candidates = [year - 1, year, year + 1].map(
    (y) =>
      `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
  );

  return candidates.reduce((best, date) =>
    Math.abs(Date.parse(date) - Date.parse(today)) <
    Math.abs(Date.parse(best) - Date.parse(today))
      ? date
      : best,
  );
}

/** The chain's working Sunday page; null when it names no Sunday, or one already past. */
export function parseEurospinSundays(
  html: string,
  today: string,
): IEurospinSunday | null {
  const heading = HEADING.exec(plainText(html));

  if (!heading) return null;

  const date = sundayDate(Number(heading[1]), Number(heading[2]), today);

  if (date < today || date > addDays(today, 7)) return null;

  // Only bold names after the heading belong to the list.
  const list = html.slice(Math.max(0, html.search(/nedjelju/i)));
  const listed = [...list.matchAll(/<b>/g)].length;
  const open = [...list.matchAll(STORE)].flatMap((match) => {
    const [town, ...street] = plainText(match[1]!).split(",");
    const range = parseClockRange(plainText(match[3]!));

    return town && street.length && range
      ? [
          {
            town: town.trim(),
            street: street.join(",").trim(),
            ranges: [range],
          },
        ]
      : [];
  });

  return { date, open, unread: listed - open.length };
}

// The store finder writes Đakovo with an Icelandic Ð, and "Zagreb - Dubec" as "Zagreb Dubec".
function townKey(town: string | undefined): string {
  return normalizeCity(
    (town ?? "").replace(/[Ðð]/g, "Đ").replace(/\s+-\s+/g, " "),
  );
}

// A town's only store whose address has no number (Đakovo's is "Stop shop") is taken by its town alone.
function findStore(
  records: IHoursRecord[],
  entry: IEurospinSunday["open"][number],
): IHoursRecord | null | undefined {
  const inTown = records.filter(
    (record) => townKey(record.city) === townKey(entry.town),
  );

  const street = parseAddress(entry.street);

  // A town spelled differently from our store's still counts as a miss when its street and number are ours.
  if (inTown.length === 0) {
    const elsewhere = records.some((record) =>
      addressesMatch(
        street,
        parseAddress(cleanUpstreamAddress(record.address)),
      ),
    );

    // A store with no town written could be this one, so it cannot be ruled out either.
    const townless = records.some((record) => !townKey(record.city));

    return elsewhere || townless ? null : undefined;
  }

  const found = inTown.find((record) =>
    addressesMatch(street, parseAddress(cleanUpstreamAddress(record.address))),
  );
  const onlyStore = inTown.length === 1 ? inTown[0] : undefined;

  return (
    found ??
    (onlyStore && !parseAddress(onlyStore.address).number ? onlyStore : null)
  );
}

/**
 * Listed stores get that Sunday's hours. The rest are closed that day, but only when every listed store in a town we
 * have was found, since one missed match would otherwise show an open store as closed. A listed town we have no store
 * in (Dugo Selo on 13.12.2026.) is not ours to show.
 */
export function applyEurospinSundays(
  records: IHoursRecord[],
  sunday: IEurospinSunday,
): IHoursRecord[] {
  const matched = new Map<IHoursRecord, TimeRangeDto[]>();
  let missed = 0;

  for (const entry of sunday.open) {
    const record = findStore(records, entry);

    if (record) matched.set(record, entry.ranges);
    else if (record === null) missed++;
  }

  const everyoneRead =
    missed === 0 && sunday.unread === 0 && sunday.open.length > 0;

  return records.map((record) => {
    const ranges = matched.get(record) ?? (everyoneRead ? [] : null);
    const hours = { ...record.hours, datesComplete: everyoneRead };

    if (!ranges) return { ...record, hours };

    const dated = [
      ...hours.dated.filter((day) => day.date !== sunday.date),
      { date: sunday.date, ranges },
    ];

    return { ...record, hours: { ...hours, dated } };
  });
}
