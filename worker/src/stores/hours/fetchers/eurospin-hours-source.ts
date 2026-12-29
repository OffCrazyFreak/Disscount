import { z } from "zod";

import { parseEurospinPage } from "../chains/eurospin-hours.js";
import {
  applyEurospinSundays,
  parseEurospinSundays,
} from "../chains/eurospin-sundays.js";
import { zagrebClock } from "../zagreb-clock.js";
import type { IHoursRecord, IHoursSource } from "../hours-source-types.js";
import { sanitizeCoordinates } from "../../croatia-bounds.js";
import { delay, fetchJson, fetchText } from "../../http.js";
import { EUROSPIN_STORES_URL } from "../../sources/locators/eurospin-locator.js";
import { log } from "../../../log.js";

// One page a second, as for Lidl: 42 stores take under a minute.
const PAGE_INTERVAL_MS = 1_000;

const SUNDAYS_URL = "https://www.eurospin.com/hr-hr/radne-nedjelje/";

const listSchema = z.object({
  data: z.object({
    stores: z.array(
      z.object({
        businessStoreId: z.string(),
        streetAddress: z.string(),
        city: z.string().nullish(),
        latitude: z.number(),
        longitude: z.number(),
        storeDetailUrl: z.string().nullish(),
        openSunday: z.boolean().catch(false),
      }),
    ),
  }),
});

/** Weekly hours sit only on each store's own page since the site moved to eurospin.com/hr-hr (2026-12-08). */
export const eurospinHoursSource: IHoursSource = {
  chain: "eurospin",

  async fetchHours(signal, codes) {
    const { stores } = listSchema.parse(
      await fetchJson(EUROSPIN_STORES_URL, signal),
    ).data;
    const records: IHoursRecord[] = [];

    for (const store of stores) {
      const pageUrl = store.storeDetailUrl;
      const point = sanitizeCoordinates(store.latitude, store.longitude);

      if (!codes.has(store.businessStoreId) || !point) continue;
      if (!pageUrl?.startsWith("https://www.eurospin.com/")) continue;

      try {
        const hours = parseEurospinPage(
          await fetchText(pageUrl, signal),
          store.openSunday,
        );

        if (hours) {
          records.push({
            code: store.businessStoreId,
            address: store.streetAddress.trim(),
            city: store.city?.trim() || undefined,
            ...point,
            hours,
            pageUrl,
          });
        }
      } catch (error) {
        if (signal.aborted) throw error;

        // One page failing costs that store, not the chain.
        log.warn("eurospin hours page failed", {
          pageUrl,
          error: String(error),
        });
      }

      await delay(PAGE_INTERVAL_MS, signal);
    }

    return withWorkingSunday(records, signal);
  },
};

// Without the page the run says nothing about Sundays, so no saved one may be read as withdrawn.
function unvouched(records: IHoursRecord[]): IHoursRecord[] {
  return records.map((record) => ({
    ...record,
    hours: { ...record.hours, datesComplete: false },
  }));
}

// The weekly hours stand without it, so a failed Sunday page only leaves the Sunday unconfirmed.
async function withWorkingSunday(
  records: IHoursRecord[],
  signal: AbortSignal,
): Promise<IHoursRecord[]> {
  try {
    const sunday = parseEurospinSundays(
      await fetchText(SUNDAYS_URL, signal),
      zagrebClock(new Date()).date,
    );

    return sunday ? applyEurospinSundays(records, sunday) : unvouched(records);
  } catch (error) {
    if (signal.aborted) throw error;

    log.warn("eurospin working Sundays failed", { error: String(error) });

    return unvouched(records);
  }
}
