import { fetchText } from "../../../http.js";
import type { IHoursSource } from "../../hours-source-types.js";
import { emptyWeek, parseDayText } from "../../parse/hours-text.js";

const SITE = "https://www.bakmaz.hr";

export const bakmazHoursSource: IHoursSource = {
  chain: "bakmaz",
  templateOnly: true,
  async fetchHours(signal) {
    const page = await fetchText(SITE, signal);
    const asset = /<script\b[^>]*\bsrc="(\/assets\/index-[\w-]+\.js)"/i.exec(
      page,
    )?.[1];
    if (!asset) throw new Error("Bakmaz locator script was not found");
    const script = await fetchText(`${SITE}${asset}`, signal);
    const stores = /\bprodavaonice:\s*\[\s*(\{slug:`[\s\S]*?\})\s*\]/.exec(
      script,
    )?.[1];
    if (!stores)
      throw new Error("Bakmaz store list was not found in the locator script");

    return Array.from(stores.matchAll(/\{slug:`([^`]+)`[^{}]*\}/g)).flatMap(
      ([row, slug]) => {
        const code = /\bsifra:`MT\s+(\d+)`/.exec(row!)?.[1];
        const text = /\bradnoVrijeme:`Pon\s*[-\u2013]\s*Sub\s+([^`]+)`/i.exec(
          row!,
        )?.[1];
        const address = /\badresa:`([^`]+)`/.exec(row!)?.[1];
        const city = /\bgrad:`([^`]+)`/.exec(row!)?.[1];
        const times = text && parseDayText(text);
        if (
          !code ||
          !address ||
          !times ||
          !times.length ||
          !/^[\w-]+$/.test(slug ?? "")
        )
          return [];
        const weekly = emptyWeek();
        weekly.fill(times, 0, 6);
        return [
          {
            code,
            address,
            city,
            hours: { weekly, dated: [] },
            pageUrl: `${SITE}/prodajna-mjesta/${slug}`,
          },
        ];
      },
    );
  },
};
