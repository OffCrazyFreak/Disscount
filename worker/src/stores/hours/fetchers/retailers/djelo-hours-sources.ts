import { fetchText } from "../../../http.js";
import type { IHoursSource } from "../../hours-source-types.js";
import {
  emptyWeek,
  fold,
  parseDayText,
  plainText,
} from "../../parse/hours-text.js";
import { fetchAgileLocatorHours } from "./agile-locator-hours.js";

const DJELO = "https://djelo.hr/prodavaonice/";
const VODICE = "https://djelo-vodice.hr/?page=stores";

function priceCode(number: string | undefined): string | undefined {
  return number && `02${number.padStart(3, "0")}`;
}

export const djeloHoursSource: IHoursSource = {
  chain: "djelo",
  templateOnly: true,
  async fetchHours(signal) {
    return fetchAgileLocatorHours(
      DJELO,
      (title) => priceCode(/^D-(\d{1,3})\b/i.exec(title)?.[1]),
      signal,
    );
  },
};

// The two retailers both number their branches "Djelo", so each list belongs to only one chain.
export const djeloVodiceHoursSource: IHoursSource = {
  chain: "djelo_vodice",
  templateOnly: true,
  async fetchHours(signal) {
    const page = await fetchText(VODICE, signal);
    const cards = page.matchAll(
      /<article\s+class="store-card"[^>]*>([\s\S]*?)<\/article>/gi,
    );
    return Array.from(cards).flatMap(([, card = ""]) => {
      const code = priceCode(/<span>DJELO (\d{1,3})<\/span>/i.exec(card)?.[1]);
      const city = /<h2>([\s\S]*?)<\/h2>/i.exec(card)?.[1];
      const address = /<p>([\s\S]*?)<\/p>/i.exec(card)?.[1];
      const hours =
        /<div class="store-hours">\s*<span>([^<]+)<\/span>\s*<strong>([^<]+)<\/strong>/i.exec(
          card,
        );
      if (
        !code ||
        !city ||
        !address ||
        !hours ||
        !/^ponedjeljak\s*[-\u2013]\s*subota$/.test(fold(hours[1]!))
      )
        return [];
      const weekdays = parseDayText(hours[2]!);
      if (!weekdays || !weekdays.length) return [];
      const weekly = emptyWeek();
      weekly.fill(weekdays, 0, 6);
      return [
        {
          code,
          city: plainText(city),
          address: plainText(address),
          hours: { weekly, dated: [] },
          pageUrl: VODICE,
        },
      ];
    });
  },
};
