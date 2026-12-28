import { isInCroatia } from "@/lib/store-locations/croatia-bounds";

export interface IIpLocation {
  lat: number;
  lon: number;
}

/** The name Cloudflare gives the visitor's own rough place in `Server-Timing` (docs/INFRASTRUCTURE.md). */
export const PLACE_TIMING = "place";

/** `<latitude> <longitude>`, as the Cloudflare rule writes them. */
export const PLACE_PATTERN = /^(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)$/;

// About a kilometre: enough to centre and sort, no finer than the guess is.
function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Only a guess inside Croatia is used. */
export function readIpLocation(
  timings: readonly Pick<PerformanceServerTiming, "name" | "description">[],
): IIpLocation | null {
  const place = timings.find(({ name }) => name === PLACE_TIMING);
  const [, latText, lonText] = place?.description.match(PLACE_PATTERN) ?? [];

  if (!latText || !lonText) return null;

  const lat = Number(latText);
  const lon = Number(lonText);

  return isInCroatia(lat, lon) ? { lat: round(lat), lon: round(lon) } : null;
}

/** From the answer that opened this tab, so a page reached inside the app knows it too. */
export function ipLocationOfThisVisit(): IIpLocation | null {
  const [visit] = performance.getEntriesByType(
    "navigation",
  ) as PerformanceNavigationTiming[];

  // Safari before 16.4 has no server timings.
  return readIpLocation(visit?.serverTiming ?? []);
}
