import { fetchText } from "../../../http.js";
import { decodeEntities } from "../../../text.js";
import type {
  IDatedRanges,
  IHoursRecord,
  IHoursSource,
} from "../../hours-source-types.js";
import {
  comingSunday,
  fold,
  parseDayText,
  plainText,
  weekFromLabelled,
} from "../../parse/hours-text.js";
import { addDays, zagrebClock } from "../../zagreb-clock.js";

const FINDER = "https://slavonija-boskovic.hr/poslovnice/";

function workdays(text: string): [string, string][] {
  if (parseDayText(text)) return [["pon-pet", text]];

  return text.split(/(?<=\d)\s*[,;]\s*(?=\p{L})/u).flatMap((line) => {
    const parts =
      /^([\p{L}, \-\u2013]+?)\s*(?::\s*|\s+(?:od\s+)?)(\d.*)$/iu.exec(line);
    if (!parts) return [];

    const label = fold(parts[1]!).replace(/\but\b/g, "uto");
    const ranges = parts[2]!
      .replace(/\bte od\b|&/gi, " / ")
      .replace(/\bdo\b/gi, "-");
    return label
      .split(/\s*(?:,|\bi\b)\s*/)
      .map((day): [string, string] => [day, ranges]);
  });
}

function datedSundays(text: string, today: string): IDatedRanges[] {
  const firstDate = /,\s*\d{1,2}\.\d{1,2}\./.exec(text);
  if (!firstDate) return [];

  const ranges = parseDayText(text.slice(0, firstDate.index));
  if (!ranges) return [];

  const dates = new Set<string>();
  for (const token of text.slice(firstDate.index + 1).split(",")) {
    const parts = /^(\d{1,2})\.(\d{1,2})\.(?:\s*(\d{4})\.?)?$/.exec(
      token.trim(),
    );
    if (!parts) continue;

    const [, day, month, year] = parts;
    const monthDay = `${month!.padStart(2, "0")}-${day!.padStart(2, "0")}`;
    dates.add(year ? `${year}-${monthDay}` : monthDay);
  }
  const limit = addDays(today, 14);
  const dated: IDatedRanges[] = [];
  for (let date = comingSunday(today); date <= limit; date = addDays(date, 7)) {
    if (dates.has(date) || dates.has(date.slice(5)))
      dated.push({ date, ranges });
  }
  return dated;
}

function readBranch(
  code: string,
  card: string,
  today: string,
): IHoursRecord | null {
  const cells = Array.from(
    card.matchAll(
      /<div class="elementor-widget-container">([\s\S]*?)<\/div>/gi,
    ),
    ([, cell]) => plainText(decodeEntities(cell!)),
  );

  const index = cells.findIndex((cell) => fold(cell) === "radno vrijeme");
  const [
    weekdayLabel = "",
    weekdays = "",
    saturdayLabel = "",
    saturday = "",
    sundayLabel = "",
    sunday = "",
  ] = cells.slice(index + 1, index + 7);
  if (
    index < 1 ||
    !/^ponedjeljak\s*[-\u2013]\s*petak:$/i.test(weekdayLabel) ||
    fold(saturdayLabel) !== "subota:"
  )
    return null;

  const weekly = weekFromLabelled(workdays(weekdays));
  weekly[5] = parseDayText(saturday);
  weekly[6] = null;
  const dated =
    fold(sundayLabel) === "nedjelja:" ? datedSundays(sunday, today) : [];

  return weekly.some((day) => day !== null)
    ? { code, address: cells[0]!, hours: { weekly, dated }, pageUrl: FINDER }
    : null;
}

export const boskovicHoursSource: IHoursSource = {
  chain: "boskovic",
  datedInOverlay: true,
  async fetchHours(signal, codes) {
    const page = await fetchText(FINDER, signal);
    const sections = page.split(/<h2\b[^>]*>\s*PJ\s*(\d+)\s*<\/h2>/i);
    if (sections.length < 3)
      throw new Error("Bošković did not publish its branch cards");

    const today = zagrebClock(new Date()).date;
    const records = new Map<string, IHoursRecord | null>();
    for (let index = 1; index < sections.length; index += 2) {
      const code = sections[index]!;
      if (!codes.has(code)) continue;
      records.set(
        code,
        records.has(code)
          ? null
          : readBranch(code, sections[index + 1]!, today),
      );
    }

    return [...records.values()].filter((record) => record !== null);
  },
};
