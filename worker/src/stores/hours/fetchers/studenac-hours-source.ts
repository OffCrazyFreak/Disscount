import {
  parseStudenacList,
  parseStudenacPage,
} from "../chains/studenac-hours.js";
import type { IHoursRecord, IHoursSource } from "../hours-source-types.js";
import { delay, fetchText } from "../../http.js";
import { log } from "../../../log.js";

const LIST_URL = "https://www.studenac.hr/trgovine";

const PAGE_INTERVAL_MS = 1_000;

/** The list has only today's hours, so only upstream's stores (about 20 of 1,433) are fetched. */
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

    for (const card of cards) {
      await delay(PAGE_INTERVAL_MS, signal);

      try {
        const hours = parseStudenacPage(await fetchText(card.pageUrl, signal));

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
