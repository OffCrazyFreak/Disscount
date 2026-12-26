import { z } from "zod";

import {
  parseSparHours,
  sparHoursFields,
} from "../../hours/chains/spar-hours.js";
import { zagrebClock } from "../../hours/zagreb-clock.js";
import { fetchPlacedRows } from "../fetch-placed-rows.js";
import type { IStoreLocator } from "../../store-location-types.js";

const URL = "https://www.spar.hr/lokacije/_jcr_content.stores.v2.html";

const storeSchema = z.object({
  address: z.string(),
  city: z.string().nullish(),
  zipCode: z.string().nullish(),
  latitude: z.number().nullish(),
  longitude: z.number().nullish(),
  ...sparHoursFields,
});

export const sparLocator: IStoreLocator = {
  chain: "spar",

  async fetchStores(signal) {
    const placed = await fetchPlacedRows(URL, storeSchema, signal, (row) => [
      row.latitude,
      row.longitude,
    ]);
    const { date: today } = zagrebClock(new Date());

    return placed.map(({ row, point }) => ({
      address: row.address.replace(/\s+/g, " ").trim(),
      city: row.city?.trim() || undefined,
      zipcode: row.zipCode?.trim() || undefined,
      hours: parseSparHours(row, today),
      // Spar's pages show scripts a Cloudflare challenge, so the link checker reports them unverified.
      pageUrl: row.pageUrl?.startsWith("/lokacije/")
        ? `https://www.spar.hr${row.pageUrl}`
        : undefined,
      ...point,
    }));
  },
};
