import { eurospinHoursSource } from "./fetchers/eurospin-hours-source.js";
import { lidlHoursSource } from "./fetchers/lidl-hours-source.js";
import { studenacHoursSource } from "./fetchers/studenac-hours-source.js";
import { trgocentarHoursSource } from "./fetchers/trgocentar-hours-source.js";
import { trgovinaKrkHoursSource } from "./fetchers/trgovina-krk-hours-source.js";
import type { IHoursRecord, IHoursSource } from "./hours-source-types.js";
import { storeLocators } from "../sources/index.js";
import type { IStoreLocator } from "../store-location-types.js";

// These chains publish better hours elsewhere than in their locator feed.
const OWN_SOURCES = [
  eurospinHoursSource,
  lidlHoursSource,
  studenacHoursSource,
  trgocentarHoursSource,
  trgovinaKrkHoursSource,
];

function fromLocator(locator: IStoreLocator): IHoursSource {
  return {
    chain: locator.chain,
    async fetchHours(signal) {
      const stores = await locator.fetchStores(signal);

      return stores.flatMap((store): IHoursRecord[] =>
        store.hours ? [{ ...store, hours: store.hours }] : [],
      );
    },
  };
}

export const hoursSources: IHoursSource[] = [
  ...OWN_SOURCES,
  ...storeLocators
    .filter(
      (locator) => !OWN_SOURCES.some((own) => own.chain === locator.chain),
    )
    .map(fromLocator),
];
