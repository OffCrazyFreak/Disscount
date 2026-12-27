import { sanitizeCoordinates } from "../../../croatia-bounds.js";
import { fetchText } from "../../../http.js";
import type { IHoursRecord, IHoursSource } from "../../hours-source-types.js";
import { plainText, weekFromLabelled } from "../../parse/hours-text.js";
import { labelledLines } from "../../parse/labelled-lines.js";

const FINDER = "https://pivac.hr/hr/prodajna-mjesta";

function recordFrom(card: string): IHoursRecord | null {
  const point = sanitizeCoordinates(
    Number(/\bdata-lat="([^"]+)"/.exec(card)?.[1]),
    Number(/\bdata-lng="([^"]+)"/.exec(card)?.[1]),
  );
  const rawAddress = /class="address"[^>]*>([\s\S]*?)<\/div>/i.exec(card)?.[1];
  const rawHours =
    /class="working-hours"[^>]*>[\s\S]*?class="value"[^>]*>([\s\S]*?)<\/div>/i.exec(
      card,
    )?.[1];
  if (!point || !rawAddress || !rawHours) return null;

  const address = /^(.*?),\s*(\d{5}),*\s*(.+)$/.exec(plainText(rawAddress));
  if (!address) return null;
  const lines = labelledLines(rawHours.replace(/(?<=\d)\s*h\b/gi, ""));
  const weekly = weekFromLabelled(lines);
  weekly[6] = null;
  if (!weekly.some((day) => day && day.length > 0)) return null;

  return {
    ...point,
    address: address[1]!,
    zipcode: address[2],
    city: address[3],
    hours: { weekly, dated: [] },
    pageUrl: FINDER,
  };
}

export const pivacHoursSource: IHoursSource = {
  chain: "pivac",
  templateOnly: true,
  async fetchHours(signal) {
    const page = await fetchText(FINDER, signal);
    const byAddress = new Map<string, IHoursRecord[]>();
    for (const card of page
      .split(/(?=<div\s+data-views-row-index=)/i)
      .slice(1)) {
      const record = recordFrom(card);
      if (!record) continue;
      const key = `${record.address},${record.zipcode}`.toLowerCase();
      const choices = byAddress.get(key) ?? [];
      choices.push(record);
      byAddress.set(key, choices);
    }
    // Co-located butcher and grocery counters may publish different hours.
    return [...byAddress.values()].flatMap(([first, ...others]) =>
      first &&
      others.every(
        (store) => JSON.stringify(store.hours) === JSON.stringify(first.hours),
      )
        ? [first]
        : [],
    );
  },
};
