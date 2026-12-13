import type { HoursSource } from "./hours-source-types.js";

// Chains whose own sites we read. Turning one off honours a request to stop; also turn it off in the web app's
// `HOURS_CHAINS`, which hides its hours.
const CHAINS_READ = new Set([
  "boso",
  "branka",
  "dm",
  "eurospin",
  "kaufland",
  "konzum",
  "ktc",
  "lidl",
  "ntl",
  "plodine",
  "ribola",
  "roto",
  "spar",
  "stanic",
  "studenac",
  "tommy",
  "trgocentar",
  "trgovina-krk",
]);

// OpenStreetMap data is ODbL and not scraped from a chain, so it stays on for a chain whose own source is off.
const OSM_HOURS_ENABLED = true;

export function isHoursSourceEnabled(
  chain: string,
  source: HoursSource,
): boolean {
  return source === "osm" ? OSM_HOURS_ENABLED : CHAINS_READ.has(chain);
}
