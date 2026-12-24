import type { HoursSource } from "./hours-source-types.js";

// Chains whose own sites we read, with each one's store finder. Removing one honours a request to stop and hides its
// hours; also turn it off in the web app's `HOURS_CHAINS`, which builds the hours while the worker's are missing.
const CHAINS_READ = new Map([
  ["boso", "https://www.boso.hr/"],
  ["branka", "https://www.branka.hr/"],
  ["dm", "https://www.dm.hr/trgovine"],
  ["eurospin", "https://www.eurospin.hr/nase-poslovnice/"],
  ["kaufland", "https://www.kaufland.hr/usluge/pretraga-poslovnica.html"],
  ["konzum", "https://trgovine.konzum.hr/"],
  ["ktc", "https://www.ktc.hr/"],
  ["lidl", "https://www.lidl.hr/s/hr-HR/trazilica-trgovina/"],
  ["ntl", "https://www.ntl.hr/prodajna-mjesta"],
  ["plodine", "https://www.plodine.hr/supermarketi"],
  ["ribola", "https://www.ribola.hr/"],
  ["roto", "https://www.roto-trgovina.hr/"],
  ["spar", "https://www.spar.hr/lokacije"],
  ["stanic", "https://www.stanic.hr/"],
  ["studenac", "https://www.studenac.hr/trgovine"],
  ["tommy", "https://www.tommy.hr/prodavaonice"],
  ["trgocentar", "https://www.trgocentar.com/"],
  ["trgovina-krk", "https://www.trgovina-krk.hr/"],
]);

// OpenStreetMap data is ODbL and not scraped from a chain, so it stays on for a chain whose own source is off.
const OSM_HOURS_ENABLED = true;

export function isHoursSourceEnabled(
  chain: string,
  source: HoursSource,
): boolean {
  return source === "osm" ? OSM_HOURS_ENABLED : CHAINS_READ.has(chain);
}

/** Where a shopper can check the hours of a store without a page of its own. */
export function storeFinderOf(chain: string): string | null {
  return CHAINS_READ.get(chain) ?? null;
}
