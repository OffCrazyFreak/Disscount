import type { IHoursSource } from "../../hours-source-types.js";
import { fetchAgileLocatorHours } from "./agile-locator-hours.js";

const FINDER = "https://www.inovine.hr/lokator-prodajnih-mjesta/";

export const inovineHoursSource: IHoursSource = {
  chain: "inovine",
  templateOnly: true,
  async fetchHours(signal) {
    return fetchAgileLocatorHours(
      FINDER,
      (title) => /^Prodajno mjesto\s+(\d+)$/i.exec(title)?.[1],
      signal,
    );
  },
};
