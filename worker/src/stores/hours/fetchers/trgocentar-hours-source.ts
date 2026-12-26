import { parseTrgocentarSundays } from "../chains/trgocentar-hours.js";
import type { IHoursSource } from "../hours-source-types.js";
import { zagrebClock } from "../zagreb-clock.js";
import { addressesMatch, parseAddress } from "../../address-key.js";
import { delay, fetchText } from "../../http.js";
import { trgocentarLocator } from "../../sources/locators/trgocentar-locator.js";

const SUNDAYS_URL = "https://trgocentar.com/radne-nedjelje/";

/** The sheet names each shop by cijene-api's code and settles every Sunday of its month. */
export const trgocentarHoursSource: IHoursSource = {
  chain: "trgocentar",

  async fetchHours(signal) {
    const stores = await trgocentarLocator.fetchStores(signal);

    await delay(1_000, signal);

    const today = zagrebClock(new Date()).date;
    const sundays = parseTrgocentarSundays(
      await fetchText(SUNDAYS_URL, signal),
      today,
    );

    return stores.flatMap((store) => {
      if (!store.hours) return [];

      const address = parseAddress(store.address);
      const sheet = sundays.find((row) =>
        addressesMatch(address, parseAddress(row.address.split(",")[0])),
      );

      return [
        {
          ...store,
          code: sheet?.code,
          hours: { ...store.hours, dated: sheet?.dated ?? [] },
        },
      ];
    });
  },
};
