import { z } from "zod";

import { sanitizeCoordinates } from "../../croatia-bounds.js";
import { croatianHolidaysBetween } from "../../hours/croatian-holidays.js";
import { weekFromLabelled } from "../../hours/parse/hours-text.js";
import {
  addDays,
  isoWeekday,
  SUNDAY,
  zagrebClock,
} from "../../hours/zagreb-clock.js";
import { fetchText } from "../../http.js";
import { readPlacedAddress } from "../../sync/matching/address-place.js";
import type {
  ILocatorStore,
  IStoreLocator,
} from "../../store-location-types.js";

const PAGE_URL = "https://ntl.hr/prodajna-mjesta";

const storeSchema = z.object({
  title: z.string().optional(),
  street: z.string(),
  place: z.string().optional(),
  position: z.object({
    lat: z.coerce.number(),
    lng: z.coerce.number(),
  }),
  working_hours: z
    .array(z.object({ name: z.string(), time: z.string() }))
    .catch([]),
});

// The page hands its map script the whole store list as a JS literal.
const LOCATIONS_PATTERN =
  /var locations = (\[[\s\S]*?\]);\s*(?:\/\*|<\/script>|var )/;

function parseLocations(html: string): unknown[] {
  const literal = LOCATIONS_PATTERN.exec(html)?.[1];

  if (!literal) throw new Error("NTL page has no locations array");

  const parsed: unknown = JSON.parse(literal);

  if (!Array.isArray(parsed)) throw new Error("NTL locations is not an array");

  return parsed;
}

// "place" looks like "10290 Zaprešić": postcode first, then the settlement.
function splitPlace(place: string | undefined) {
  const match = /^(\d{5})\s+(.+)$/.exec(place?.trim() ?? "");

  return match
    ? { zipcode: match[1], city: match[2] }
    : { zipcode: undefined, city: place?.trim() || undefined };
}

// Only three and four digit numbers follow the code scheme; shorter ones belong to stores coded otherwise.
function codeSuffixOf(title: string | undefined): string | undefined {
  return /\bbr\.?\s*(\d{3,4})\s*$/i.exec(title ?? "")?.[1]!.padStart(4, "0");
}

// ntl.hr misplaced these, checked 2026-10-24: CRET, TERA, two Piškorevci stores; a corrected point stops matching.
const WRONG_POINTS = [
  { title: "NTL CRET", lat: 46.0978, lon: 15.838 },
  { title: "NTL TERA", lat: 45.5593, lon: 18.6784 },
  { title: "NTL REVITA 32", lat: 45.3099, lon: 18.4091 },
  { title: "NTL T- 44", lat: 45.3056, lon: 18.4101 },
];

function isWrongPoint(title: string | undefined, lat: number, lon: number) {
  return WRONG_POINTS.some(
    (wrong) =>
      wrong.title === title?.trim() &&
      Math.abs(wrong.lat - lat) < 0.001 &&
      Math.abs(wrong.lon - lon) < 0.001,
  );
}

// "Ulica 1. svibnja bb" names a number in the street, so "bb" decides.
function isNumberless(street: string): boolean {
  const address = readPlacedAddress(street);

  return address.number === null || address.numberless;
}

export const ntlLocator: IStoreLocator = {
  chain: "ntl",

  async fetchStores(signal) {
    const html = await fetchText(PAGE_URL, signal);
    const stores: ILocatorStore[] = [];
    const { date: today } = zagrebClock(new Date());
    // The undated schedule can be cached for a week and may contain holiday closures.
    const holidayWeekdays = new Set(
      croatianHolidaysBetween(
        addDays(today, -7),
        addDays(today, SUNDAY - isoWeekday(today)),
      ).map(isoWeekday),
    );

    for (const raw of parseLocations(html)) {
      const parsed = storeSchema.safeParse(raw);

      if (!parsed.success) continue;

      const coordinates = sanitizeCoordinates(
        parsed.data.position.lat,
        parsed.data.position.lng,
      );

      if (
        !coordinates ||
        isWrongPoint(parsed.data.title, coordinates.lat, coordinates.lon)
      )
        continue;

      stores.push({
        codeSuffix: codeSuffixOf(parsed.data.title),
        // ntl.hr pins numberless addresses at the street centre or a wrong village.
        approximate: isNumberless(parsed.data.street),
        address: parsed.data.street,
        ...splitPlace(parsed.data.place),
        // A week-long LiteSpeed cache means its "open this Sunday" flag may be stale, so it is not used.
        hours: parsed.data.working_hours.length
          ? {
              weekly: weekFromLabelled(
                parsed.data.working_hours.map(({ name, time }) => [name, time]),
              ).map((ranges, day) =>
                ranges?.length === 0 && holidayWeekdays.has(day)
                  ? null
                  : ranges,
              ),
              dated: [],
            }
          : undefined,
        ...coordinates,
      });
    }

    return stores;
  },
};
