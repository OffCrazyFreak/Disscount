import { z } from "zod";

import { sanitizeCoordinates } from "../../croatia-bounds.js";
import { fetchJson } from "../../http.js";
import { normalizeCroatianPhone } from "../../phone.js";
import type {
  ILocatorStore,
  IStoreLocator,
} from "../../store-location-types.js";

// The plugin's public AJAX action returns every premises, but extras are harmless because stores match by address.
const URL =
  "https://trgovina-krk.hr/wp-admin/admin-ajax.php?action=asl_load_stores&load_all=1&layout=1";

const rowSchema = z.object({
  street: z.string(),
  city: z.string(),
  postal_code: z.string().nullish(),
  lat: z.coerce.number(),
  lng: z.coerce.number(),
  phone: z.string().nullish(),
});

export const trgovinaKrkLocator: IStoreLocator = {
  chain: "trgovina-krk",
  publishesPhones: true,

  async fetchStores(signal) {
    const rows = z.array(z.unknown()).parse(await fetchJson(URL, signal));
    const stores: ILocatorStore[] = [];

    for (const row of rows) {
      const parsed = rowSchema.safeParse(row);
      if (!parsed.success) continue;

      const coordinates = sanitizeCoordinates(parsed.data.lat, parsed.data.lng);
      if (!coordinates || !parsed.data.street.trim()) continue;

      stores.push({
        address: parsed.data.street.trim(),
        city: parsed.data.city.trim(),
        zipcode: parsed.data.postal_code?.trim() || undefined,
        phone: normalizeCroatianPhone(parsed.data.phone) ?? undefined,
        ...coordinates,
      });
    }

    return stores;
  },
};
