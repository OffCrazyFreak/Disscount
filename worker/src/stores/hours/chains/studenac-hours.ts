import { croatianHolidaysBetween } from "../croatian-holidays.js";
import type { IParsedHours } from "../hours-source-types.js";
import { dayIndex, parseDayText, plainText } from "../parse/hours-text.js";
import { addDays } from "../zagreb-clock.js";

/** This week supplies exact dates; only its ordinary days inform the template. */
export function parseStudenacPage(
  html: string,
  today: string,
): IParsedHours | undefined {
  const start = html.indexOf('class="marketsingle__workhours"');
  const block = start === -1 ? null : html.slice(start, start + 4_000);
  const window =
    block &&
    /<small>(\d\d)\.(\d\d)\s*-\s*\d\d\.(\d\d)\.(\d{4})\.?<\/small>/.exec(block);

  if (!block || !window) return undefined;

  // "28.12 - 03.01.2027." starts in the year before the one the page prints.
  const endYear = Number(window[4]);
  const year = Number(window[2]) > Number(window[3]) ? endYear - 1 : endYear;
  const monday = `${year}-${window[2]}-${window[1]}`;
  // An old cached page can pair last week's heading with this week's holiday hours.
  if (new Date(`${monday}T12:00:00Z`).getUTCDay() !== 1) return undefined;
  const sunday = addDays(monday, 6);
  if (today < monday || today > sunday) return undefined;

  const weekly: IParsedHours["weekly"] = Array.from({ length: 7 }, () => null);

  for (const row of block.matchAll(
    /<li>\s*([^:<]+):\s*<strong[^>]*>([\s\S]*?)<\/strong>/g,
  )) {
    const day = dayIndex(row[1]!);
    const ranges = parseDayText(
      plainText(row[2]!.replace(/<br\s*\/?>/g, " / ")),
    );

    if (day !== -1) weekly[day] = ranges;
  }

  const dated = weekly.flatMap((ranges, day) =>
    ranges ? [{ date: addDays(monday, day), ranges }] : [],
  );
  const holidays = new Set(croatianHolidaysBetween(monday, sunday));
  return {
    weekly: weekly.map((ranges, day) =>
      holidays.has(addDays(monday, day)) ? null : ranges,
    ),
    dated,
  };
}

export interface IStudenacCard {
  code: string;
  address: string;
  city?: string;
  pageUrl: string;
}

export function parseStudenacList(html: string): IStudenacCard[] {
  return html
    .split('<li class="marketlisting__item"')
    .slice(1)
    .flatMap((card) => {
      const code = /data-store-id="(\d+)"/.exec(card)?.[1];
      const title = /class="card__title">([^<]*)</.exec(card)?.[1];
      const pageUrl =
        /href="(https:\/\/www\.studenac\.hr\/trgovine\/\d+\/[\w-]+)"/.exec(
          card,
        )?.[1];

      if (!code || !title || !pageUrl) return [];

      const text = plainText(title);
      const cut = text.lastIndexOf(",");

      return [
        {
          code,
          address: cut === -1 ? text : text.slice(0, cut).trim(),
          city: cut === -1 ? undefined : text.slice(cut + 1).trim(),
          pageUrl,
        },
      ];
    });
}
