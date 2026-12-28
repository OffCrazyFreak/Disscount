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

function thisVisit(): PerformanceNavigationTiming | undefined {
  const [visit] = performance.getEntriesByType(
    "navigation",
  ) as PerformanceNavigationTiming[];

  return visit;
}

/** From the answer that opened this tab, so a page reached inside the app knows it too. */
export function ipLocationOfThisVisit(): IIpLocation | null {
  // Safari before 16.4 has no server timings.
  return readIpLocation(thisVisit()?.serverTiming ?? []);
}

export function isVisitFromWorker(): boolean {
  return (thisVisit()?.workerStart ?? 0) > 0;
}

// Any page answers with the place; this one is ready-made, so asking costs the server nothing.
const PLACE_ADDRESS = "/offline";

export async function ipLocationNow(
  signal: AbortSignal,
): Promise<IIpLocation | null> {
  // The service worker answers only GET, so this reaches Cloudflare.
  const answer = await fetch(PLACE_ADDRESS, { method: "HEAD", signal });
  if (!answer.ok) throw new Error(`Place answered ${answer.status}`);

  const [, description] =
    answer.headers
      .get("server-timing")
      ?.match(new RegExp(`${PLACE_TIMING};desc="([^"]*)"`)) ?? [];

  return readIpLocation(
    description ? [{ name: PLACE_TIMING, description }] : [],
  );
}
