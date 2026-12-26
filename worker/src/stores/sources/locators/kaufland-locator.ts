import { sanitizeCoordinates } from "../../croatia-bounds.js";
import { parseKauflandHours } from "../../hours/chains/kaufland-hours.js";
import { delay, fetchText } from "../../http.js";
import { decodeEntities } from "../../text.js";
import type {
  ILocatorStore,
  IStoreLocator,
} from "../../store-location-types.js";

const SITEMAP_URL = "https://www.kaufland.hr/.sitemap.xml";

// robots.txt disallows "/*.klstorefinder*", so the store pages are read instead of the finder's own JSON
// (https://www.kaufland.hr/.klstorefinder.json, the same 54 stores, hours and points). Owner, 2026-12-13: keep the JSON
// as the backup should the pages change.
const STORE_PAGE =
  /https:\/\/www\.kaufland\.hr\/usluge\/poslovnica\/[\w-]+\.html/g;

// One page a second: 54 pages take about a minute.
const PAGE_INTERVAL_MS = 1_000;

function microdata(html: string, property: string): string | undefined {
  const value = new RegExp(`itemprop="${property}"[^>]*content="([^"]*)"`).exec(
    html,
  )?.[1];

  return value ? decodeEntities(value).replace(/\s+/g, " ").trim() : undefined;
}

// schema.org openingHoursSpecification blocks as the feed's "Monday|07:00|22:00" lines.
function weekOf(html: string): string[] {
  return html
    .split('itemprop="openingHoursSpecification"')
    .slice(1)
    .flatMap((block) => {
      const day = /schema\.org\/(\w+)"/.exec(block)?.[1];
      const opens = /itemprop="opens" content="(\d\d:\d\d)/.exec(block)?.[1];
      const closes = /itemprop="closes" content="(\d\d:\d\d)/.exec(block)?.[1];

      return day && opens && closes ? [`${day}|${opens}|${closes}`] : [];
    });
}

export function parseKauflandPage(
  html: string,
  pageUrl: string,
): ILocatorStore | null {
  const point = sanitizeCoordinates(
    Number(/data-lat="([\d.]+)"/.exec(html)?.[1]),
    Number(/data-lng="([\d.]+)"/.exec(html)?.[1]),
  );
  const address = microdata(html, "streetAddress");

  if (!point || !address) return null;

  const week = weekOf(html);

  return {
    // "HR3430" is cijene-api store code "3430".
    code: /data-force-store-change="HR(\d+)"/.exec(html)?.[1],
    address,
    city: microdata(html, "addressLocality"),
    zipcode: microdata(html, "postalCode"),
    hours: week.length ? parseKauflandHours(week, []) : undefined,
    pageUrl,
    ...point,
  };
}

export const kauflandLocator: IStoreLocator = {
  chain: "kaufland",

  async fetchStores(signal) {
    const pages = [
      ...new Set(
        (await fetchText(SITEMAP_URL, signal)).match(STORE_PAGE) ?? [],
      ),
    ];
    const stores: ILocatorStore[] = [];

    for (const [index, url] of pages.entries()) {
      if (index > 0) await delay(PAGE_INTERVAL_MS, signal);

      const store = parseKauflandPage(await fetchText(url, signal), url);

      if (store) stores.push(store);
    }

    return stores;
  },
};
