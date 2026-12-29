import { z } from "zod";

import {
  addressesMatch,
  cleanUpstreamAddress,
  parseAddress,
} from "../../address-key.js";
import type { IHoursSource, IParsedHours } from "../hours-source-types.js";
import {
  comingSunday,
  parseDayText,
  weekFromLabelled,
} from "../parse/hours-text.js";
import { labelledLines } from "../parse/labelled-lines.js";
import { zagrebClock } from "../zagreb-clock.js";
import { sanitizeCoordinates } from "../../croatia-bounds.js";
import { fetchJson } from "../../http.js";

const URL = "https://trgovina-krk.hr/wp-admin/admin-ajax.php";
const BRANCH_LINK =
  /^https:\/\/trgovina-krk\.hr\/prodavaonice\/[a-z0-9-]+-(\d{6})(?:-\d+)?\/?$/i;

const rowSchema = z.object({
  lat: z.coerce.number().catch(0),
  lng: z.coerce.number().catch(0),
  link: z.string(),
  adresa: z.string(),
  "radno-vrijeme": z.string(),
  radnox: z.string().catch(""),
  neradna_nedjelja: z.string().catch(""),
});

// "Trg Bana Josipa Jelačića 11, Dvor": the town follows the last comma.
function splitAddress(raw: string) {
  const cut = raw.lastIndexOf(",");

  return cut === -1
    ? { address: raw.trim() }
    : { address: raw.slice(0, cut).trim(), city: raw.slice(cut + 1).trim() };
}

/** The locator's "Otvoreno ove nedjelje" filter selects rows marked "1". */
function sundayExceptions(
  row: z.infer<typeof rowSchema>,
  date: string,
): Pick<IParsedHours, "dated" | "withdrawnDates"> {
  if (row.neradna_nedjelja !== "1") return { dated: [{ date, ranges: [] }] };

  const ranges = parseDayText(row.radnox);
  return ranges?.length
    ? { dated: [{ date, ranges }] }
    : { dated: [], withdrawnDates: [date] };
}

export const trgovinaKrkHoursSource: IHoursSource = {
  chain: "trgovina-krk",
  datedInOverlay: true,

  async fetchHours(signal, _codes, targets = []) {
    const payload = await fetchJson(URL, signal, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "action=nedjelje_map_fetch_stores&post_type=prodavaonice",
    });
    const rawRows = z.array(z.unknown()).parse(payload);
    const linkSchema = rowSchema.pick({ link: true });
    const appearances = new Map<string, number>();
    for (const raw of rawRows) {
      const row = linkSchema.safeParse(raw);
      const listedCode = row.success && BRANCH_LINK.exec(row.data.link)?.[1];
      if (listedCode)
        appearances.set(listedCode, (appearances.get(listedCode) ?? 0) + 1);
    }
    const addresses = new Map(
      targets.map(({ code, address }) => [
        code,
        parseAddress(cleanUpstreamAddress(address)),
      ]),
    );
    const sunday = comingSunday(zagrebClock(new Date()).date);

    return rawRows.flatMap((raw) => {
      const parsed = rowSchema.safeParse(raw);
      if (!parsed.success) return [];

      const row = parsed.data;
      const place = splitAddress(row.adresa);
      const point = sanitizeCoordinates(row.lat, row.lng);
      const listedCode = BRANCH_LINK.exec(row.link)?.[1];
      const pricedAddress = listedCode && addresses.get(listedCode);
      // A repeated link code or a changed street cannot identify the priced premises.
      const code =
        listedCode &&
        appearances.get(listedCode) === 1 &&
        pricedAddress &&
        addressesMatch(pricedAddress, parseAddress(place.address))
          ? listedCode
          : undefined;
      if (!point && !code) return [];

      const lines = labelledLines(row["radno-vrijeme"]).flatMap(
        ([label, value]) =>
          label.split(",").map((day): [string, string] => [day, value]),
      );
      if (lines.length === 0) return [];

      return [
        {
          ...place,
          ...point,
          code,
          hours: {
            weekly: weekFromLabelled(lines),
            ...sundayExceptions(row, sunday),
          },
          pageUrl: row.link.startsWith("https://trgovina-krk.hr/")
            ? row.link
            : undefined,
        },
      ];
    });
  },
};
