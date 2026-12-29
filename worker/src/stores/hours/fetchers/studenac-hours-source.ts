import {
  parseStudenacList,
  parseStudenacPage,
} from "../chains/studenac-hours.js";
import type { IHoursRecord, IHoursSource } from "../hours-source-types.js";
import { delay, fetchText } from "../../http.js";
import { zagrebClock } from "../zagreb-clock.js";
import { log } from "../../../log.js";

const LIST_URL = "https://www.studenac.hr/trgovine";

const PAGE_INTERVAL_MS = 1_000;

/** The list has only today's hours, so fetch details only for stores in the price data. */
export const studenacHoursSource: IHoursSource = {
  chain: "studenac",

  async fetchHours(signal, codes) {
    // Upstream writes store 53 as "T053" and store 1010 as "1010".
    const byNumber = new Map(
      [...codes].map((code) => [String(Number(code.replace(/^T/, ""))), code]),
    );
    const cards = parseStudenacList(await fetchText(LIST_URL, signal)).flatMap(
      (card) => {
        const code = byNumber.get(String(Number(card.code)));

        return code ? [{ ...card, code }] : [];
      },
    );
    const records: IHoursRecord[] = [];
    const today = zagrebClock(new Date()).date;

    for (const card of cards) {
      await delay(PAGE_INTERVAL_MS, signal);

      try {
        const hours = parseStudenacPage(
          await fetchText(card.pageUrl, signal),
          today,
        );

        if (hours) records.push({ ...card, hours });
      } catch (error) {
        log.warn("studenac hours page failed", {
          pageUrl: card.pageUrl,
          error: String(error),
        });
      }
    }

    return records;
  },
};
