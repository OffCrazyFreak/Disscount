import { log } from "../../../../log.js";
import { delay, fetchText } from "../../../http.js";
import type {
  IHoursRecord,
  IHoursSource,
  IParsedHours,
} from "../../hours-source-types.js";
import {
  dayIndex,
  emptyWeek,
  fold,
  parseDayText,
  plainText,
} from "../../parse/hours-text.js";

const SITEMAP = "https://www.petrol.hr/sitemap.xml";
const STATION =
  /^https:\/\/www\.petrol\.hr\/prodajna-mjesta\/(\d+)-pm-[^/?#]+\/?$/;

function petrolHours(page: string): IParsedHours | null {
  const sections = page.split(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i);
  const heading = sections.findIndex(
    (section, index) =>
      index % 2 === 1 && fold(plainText(section)) === "radno vrijeme",
  );
  if (heading < 0) return null;

  const rows = (sections[heading + 1] ?? "").matchAll(
    /<p class="location-detail__working-time-day">([\s\S]*?)<\/p>\s*<p class="location-detail__working-time-hour">([\s\S]*?)<\/p>/gi,
  );
  const weekly = emptyWeek();
  for (const [, label = "", cell = ""] of rows) {
    const day = fold(plainText(label));
    const time = plainText(
      cell
        .replace(/<br\s*\/?>\s*(?=<\/span>)/gi, "")
        .replace(/<br\s*\/?>/gi, ","),
    );
    if (day === "otvoreno" && /^non[- ]stop$/i.test(time)) {
      weekly.fill([{ opens: "00:00", closes: "24:00" }], 0, 6);
    } else if (day === "radnim danom") {
      weekly.fill(parseDayText(time), 0, 5);
    } else {
      const index = dayIndex(day);
      if (index >= 0 && index < 6) weekly[index] = parseDayText(time);
    }
  }
  return weekly.some((day) => day !== null)
    ? { weekly, dated: [], sundays: "weekly" }
    : null;
}

export const petrolHoursSource: IHoursSource = {
  chain: "petrol",
  templateOnly: true,
  async fetchHours(signal, codes) {
    const sitemap = await fetchText(SITEMAP, signal);
    const pages = new Map<string, string>();
    for (const [, loc] of sitemap.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)) {
      const code = STATION.exec(loc ?? "")?.[1];
      if (code && codes.has(code)) pages.set(code, loc!);
    }

    const records: IHoursRecord[] = [];
    for (const [code, pageUrl] of pages) {
      await delay(1_000, signal);
      try {
        const hours = petrolHours(await fetchText(pageUrl, signal));
        if (hours) records.push({ code, address: "", hours, pageUrl });
      } catch (error) {
        log.warn("petrol hours page failed", { pageUrl, error: String(error) });
      }
    }
    return records;
  },
};
