import { z } from "zod";

import { fetchJson } from "../../../http.js";
import type { IHoursSource } from "../../hours-source-types.js";
import { emptyWeek, parseDayText } from "../../parse/hours-text.js";

const FINDER = "https://pretrazivacpostaja.tifon.hr/hr";
const API = "https://pretrazivacpostaja.tifon.hr/api.php";
const stationSchema = z.object({
  brand: z.literal("Tifon"),
  stationStatus: z.literal("1"),
  code: z.string().regex(/^\d{10}$/),
  address: z.string().min(1),
  city: z.string(),
  postcode: z.string().optional(),
  openedHours: z.object({
    openedSummerWeekDay: z.string(),
    openedWinterWeekDay: z.string(),
    openedSummerSaturday: z.string(),
    openedWinterSaturday: z.string(),
  }),
});

export const tifonHoursSource: IHoursSource = {
  chain: "tifon",
  templateOnly: true,
  async fetchHours(signal) {
    const payload = await fetchJson(API, signal, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api: "stations", mode: "country", input: "HR" }),
    });
    return z
      .array(z.unknown())
      .parse(payload)
      .flatMap((raw) => {
        const station = stationSchema.safeParse(raw);
        if (!station.success) return [];
        const { code, address, city, postcode, openedHours } = station.data;
        // The seasonal changeover dates can be several years old.
        const weekdays =
          openedHours.openedSummerWeekDay === openedHours.openedWinterWeekDay
            ? parseDayText(openedHours.openedSummerWeekDay)
            : null;
        const saturday =
          openedHours.openedSummerSaturday === openedHours.openedWinterSaturday
            ? parseDayText(openedHours.openedSummerSaturday)
            : null;
        if (!weekdays && !saturday) return [];
        const weekly = emptyWeek();
        weekly.fill(weekdays, 0, 5);
        weekly[5] = saturday;
        return [
          {
            code: `${code.slice(-3)}T`,
            address,
            city,
            zipcode: postcode,
            hours: { weekly, dated: [], sundays: "weekly" },
            pageUrl: FINDER,
          },
        ];
      });
  },
};
