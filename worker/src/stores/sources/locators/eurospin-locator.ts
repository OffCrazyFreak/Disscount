import { z } from "zod";

import { sanitizeCoordinates } from "../../croatia-bounds.js";
import { fetchJson } from "../../http.js";
import type {
  ILocatorStore,
  IStoreLocator,
} from "../../store-location-types.js";

// The store finder page loads this list since the site moved to eurospin.com/hr-hr (2026-12-08); it also embeds a Google
// Maps key, which is never read or kept.
const SOURCE_URL =
  "https://www.eurospin.com/content/eurospin/hr/hr/home/stores/jcr:content/root/container/storelocator_copy.model.json";

const responseSchema = z.object({
  data: z.object({
    stores: z.array(
      z.object({
        businessStoreId: z.string(),
        streetAddress: z.string(),
        city: z.string().nullish(),
        zipCode: z.string().nullish(),
        latitude: z.number(),
        longitude: z.number(),
        storeDetailUrl: z.string().nullish(),
      }),
    ),
  }),
});

export const eurospinLocator: IStoreLocator = {
  chain: "eurospin",

  async fetchStores(signal) {
    const { stores } = responseSchema.parse(
      await fetchJson(SOURCE_URL, signal),
    ).data;
    const result: ILocatorStore[] = [];

    for (const store of stores) {
      const point = sanitizeCoordinates(store.latitude, store.longitude);

      if (!point) continue;

      result.push({
        // 42 of 42 equal cijene-api's Eurospin store codes (checked on the 2026-12-08 archive).
        code: store.businessStoreId,
        address: store.streetAddress.trim(),
        city: store.city?.trim() || undefined,
        zipcode: store.zipCode?.trim() || undefined,
        // Weekly hours are only on each store's page; the hours move (#869) reads them there.
        pageUrl: store.storeDetailUrl?.startsWith("https://www.eurospin.com/")
          ? store.storeDetailUrl
          : undefined,
        ...point,
      });
    }

    return result;
  },
};
