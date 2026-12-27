import {
  fetchStridonStores,
  STRIDON_STORE_FINDER,
} from "../../../sources/stridon-addresses.js";
import type { IHoursSource } from "../../hours-source-types.js";
import { weekFromLabelled } from "../../parse/hours-text.js";

// Two branch rows use a dot between the opening and closing times.
function repairSeparator(text: string): string {
  return text.replace(/^(\d{1,2}\.\d{2})\s+\.\s+(\d{1,2}\.\d{2})$/, "$1 - $2");
}

export const stridonHoursSource: IHoursSource = {
  chain: "stridon",
  templateOnly: true,
  async fetchHours(signal) {
    const stores = await fetchStridonStores(signal);
    return stores.flatMap(({ workdays, saturday, ...store }) => {
      const weekly = weekFromLabelled([
        ["pon - pet", repairSeparator(workdays)],
        ["sub", repairSeparator(saturday)],
      ]);
      return weekly.some((day) => day !== null)
        ? [
            {
              ...store,
              hours: { weekly, dated: [] },
              pageUrl: STRIDON_STORE_FINDER,
            },
          ]
        : [];
    });
  },
};
