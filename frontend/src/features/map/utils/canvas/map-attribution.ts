import { GEOAPIFY_ATTRIBUTION } from "@/lib/store-locations/geocoders/attribution";

// Asked for by both licences on every picture of their data, in these words.
export const MAP_DATA_CREDIT = "© OpenMapTiles © OpenStreetMap contributors";

// DGU's Open Licence asks for the date of the data's last change beside the source, written as Croatian dates are.
function dguCredit(dguDate: string | null | undefined): string {
  const [year, month, day] = dguDate?.split("-") ?? [];
  const asOf = year && month && day ? ` (stanje ${day}.${month}.${year}.)` : "";

  return `<a href="https://dgu.gov.hr/otvoreni-podaci/6596" target="_blank" rel="noopener noreferrer">Adrese: DGU</a>${asOf}, sadrži informacije tijela javne vlasti u skladu s Otvorenom dozvolom`;
}

// Positions come partly from these sources; the control renders HTML, so only our own fixed text and an ISO date go in.
export function mapCustomAttribution(
  dguDate: string | null | undefined,
): string[] {
  return [
    dguCredit(dguDate),
    `<a href="${GEOAPIFY_ATTRIBUTION.url}" target="_blank" rel="noopener noreferrer">${GEOAPIFY_ATTRIBUTION.text}</a>`,
    // Town centres and counties rest on its postcodes, which CC BY 4.0 lets us bundle as long as GeoNames is credited.
    '<a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">Poštanski brojevi: GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>)',
  ];
}
