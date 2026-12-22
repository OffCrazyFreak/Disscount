import type { IHoursSource, IHoursRecord } from "../hours-source-types.js";
import {
  groceryStoreIn,
  singleDays,
  weeklyOf,
} from "../parse/grocery-store-json-ld.js";
import { settleSundays } from "../parse/hours-text.js";
import { zagrebClock } from "../zagreb-clock.js";
import { sanitizeCoordinates } from "../../croatia-bounds.js";
import { delay, fetchText } from "../../http.js";
import { log } from "../../../log.js";

const SITEMAP_URL =
  "https://www.lidl.hr/s/hr-HR/trazilica-trgovina/sitemap.xml";

// ".../trazilica-trgovina/<town>/<street>/": county and town pages have one segment.
const STORE_PAGE =
  /^https:\/\/www\.lidl\.hr\/s\/hr-HR\/trazilica-trgovina\/[\w-]+\/[\w-]+\/$/;

// One page a second: 116 pages take two minutes, gentle on a site with bot detection.
const PAGE_INTERVAL_MS = 1_000;

export function parseLidlStore(
  html: string,
  pageUrl: string,
  today: string,
): IHoursRecord | null {
  const store = groceryStoreIn(html);
  const point =
    store && sanitizeCoordinates(store.geo.latitude, store.geo.longitude);

  if (!store || !point) return null;

  const special = singleDays(
    store.specialOpeningHoursSpecification ?? [],
    today,
  );

  return {
    address: store.address.streetAddress,
    city: store.address.addressLocality,
    zipcode: store.address.postalCode,
    ...point,
    // Lidl lists a store's trading Sundays about two weeks ahead.
    hours: {
      weekly: weeklyOf(store.openingHoursSpecification),
      dated: settleSundays(special, today),
    },
    pageUrl,
  };
}

export const lidlHoursSource: IHoursSource = {
  chain: "lidl",

  async fetchHours(signal) {
    const sitemap = await fetchText(SITEMAP_URL, signal);
    const pages = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
      .map((match) => match[1]!.trim())
      .filter((url) => STORE_PAGE.test(url));
    const today = zagrebClock(new Date()).date;
    const records: IHoursRecord[] = [];

    for (const pageUrl of pages) {
      await delay(PAGE_INTERVAL_MS, signal);

      try {
        const record = parseLidlStore(
          await fetchText(pageUrl, signal),
          pageUrl,
          today,
        );

        if (record) records.push(record);
      } catch (error) {
        // One page failing costs that store, not the chain.
        log.warn("lidl hours page failed", { pageUrl, error: String(error) });
      }
    }

    return records;
  },
};
