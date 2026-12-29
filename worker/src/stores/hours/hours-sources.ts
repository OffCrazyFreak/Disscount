import { bakmazHoursSource } from "./fetchers/retailers/bakmaz-hours-source.js";
import { bipaHoursSource } from "./fetchers/retailers/bipa-hours-source.js";
import { boskovicHoursSource } from "./fetchers/retailers/boskovic-hours-source.js";
import {
  djeloHoursSource,
  djeloVodiceHoursSource,
} from "./fetchers/retailers/djelo-hours-sources.js";
import { eurospinHoursSource } from "./fetchers/eurospin-hours-source.js";
import { inaHoursSource } from "./fetchers/fuel/ina-hours-source.js";
import { inovineHoursSource } from "./fetchers/retailers/inovine-hours-source.js";
import { lidlHoursSource } from "./fetchers/lidl-hours-source.js";
import { petCentarHoursSource } from "./fetchers/retailers/pet-centar-hours-source.js";
import { studenacHoursSource } from "./fetchers/studenac-hours-source.js";
import { petrolHoursSource } from "./fetchers/fuel/petrol-hours-source.js";
import { pivacHoursSource } from "./fetchers/retailers/pivac-hours-source.js";
import { stridonHoursSource } from "./fetchers/retailers/stridon-hours-source.js";
import { tifonHoursSource } from "./fetchers/fuel/tifon-hours-source.js";
import { trgocentarHoursSource } from "./fetchers/trgocentar-hours-source.js";
import { trgovinaKrkHoursSource } from "./fetchers/trgovina-krk-hours-source.js";
import type { IHoursRecord, IHoursSource } from "./hours-source-types.js";
import { storeLocators } from "../sources/index.js";
import type { IStoreLocator } from "../store-location-types.js";

// These chains publish better hours elsewhere than in their locator feed.
const OWN_SOURCES = [
  bakmazHoursSource,
  bipaHoursSource,
  boskovicHoursSource,
  djeloHoursSource,
  djeloVodiceHoursSource,
  eurospinHoursSource,
  inaHoursSource,
  inovineHoursSource,
  lidlHoursSource,
  petCentarHoursSource,
  petrolHoursSource,
  pivacHoursSource,
  studenacHoursSource,
  stridonHoursSource,
  tifonHoursSource,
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
