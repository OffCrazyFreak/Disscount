import { z } from "zod";

import { sanitizeCoordinates } from "../../croatia-bounds.js";
import { fetchJson } from "../../http.js";
import { normalizeCroatianPhone } from "../../phone.js";
import type {
  ILocatorStore,
  IStoreLocator,
} from "../../store-location-types.js";

// The plugin's public AJAX action returns every premises; extras are harmless because stores match by code, then address.
const URL =
  "https://trgovina-krk.hr/wp-admin/admin-ajax.php?action=asl_load_stores&load_all=1&layout=1";

// The title carries the price-list code, as in "Supermarket Malinska (111001)" or "Prodavaonica 1 - 125001".
const TITLE_CODE = /(?<!\d)\d{6}(?!\d)/g;

const rowSchema = z.object({
  title: z.string().nullish(),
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
        code: parsed.data.title?.match(TITLE_CODE)?.at(-1),
        address: parsed.data.street.trim(),
        city: parsed.data.city.trim(),
        zipcode: parsed.data.postal_code?.trim() || undefined,
        phone: normalizeCroatianPhone(parsed.data.phone) ?? undefined,
        ...coordinates,
      });
    }

    return withoutRepeatedCodes(stores);
  },
};

// The finder sometimes repeats a code on another premises (111110 on Lopatinec and Ravna Gora), so those match by address.
function withoutRepeatedCodes(stores: ILocatorStore[]): ILocatorStore[] {
  const seen = new Map<string, number>();

  for (const { code } of stores) {
    if (code) seen.set(code, (seen.get(code) ?? 0) + 1);
  }

  return stores.map((store) =>
    store.code && seen.get(store.code)! > 1
      ? { ...store, code: undefined }
      : store,
  );
}
