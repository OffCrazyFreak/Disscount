import { z } from "zod";

import { sanitizeCoordinates } from "../../croatia-bounds.js";
import type {
  ILocatorStore,
  IStoreLocator,
} from "../../store-location-types.js";
import { fetchPlacedRows } from "../fetch-placed-rows.js";

// The finder's own list request: an empty storeTypes returns nothing, and 1 and 2 are all its types.
const URL = `https://lokator.tisak.hr/Services/Stores.json?${new URLSearchParams(
  {
    searchObject: JSON.stringify({
      authToken: "tisak",
      services: [],
      storeTypes: [1, 2],
    }),
  },
)}`;

const storeSchema = z.object({
  code: z.coerce.string(),
  // "TRG HRVATSKOG PROLJEĆA 12<br/>35000 SLAVONSKI BROD"
  address: z.string(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
});

export function toTisakStore(
  row: z.infer<typeof storeSchema>,
): ILocatorStore | null {
  const point = sanitizeCoordinates(row.lat, row.lng);
  if (!point) return null;

  const [street = "", place = ""] = row.address.split("<br/>");
  const [, zipcode, city] = /^(\d{5})\s+(.+)$/.exec(place.trim()) ?? [];

  return {
    code: row.code,
    address: street.trim(),
    city,
    zipcode,
    ...point,
  };
}

export const tisakLocator: IStoreLocator = {
  chain: "tisak",

  async fetchStores(signal) {
    const rows = await fetchPlacedRows(URL, storeSchema, signal, (row) => [
      row.lat,
      row.lng,
    ]);

    return rows.flatMap(({ row }) => toTisakStore(row) ?? []);
  },
};
