import type { HoursSource } from "./hours-source-types.js";

// Remove a chain that asks us to stop, and turn it off in the web app's `HOURS_CHAINS`, which stands in for the worker.
const CHAINS_READ = new Map([
  ["bakmaz", "https://www.bakmaz.hr/prodajna-mjesta"],
  ["bipa", "https://bipa.hr/poslovnice/"],
  ["boso", "https://www.boso.hr/"],
  ["boskovic", "https://slavonija-boskovic.hr/poslovnice/"],
  ["branka", "https://www.branka.hr/"],
  ["djelo", "https://djelo.hr/prodavaonice/"],
  ["djelo_vodice", "https://djelo-vodice.hr/?page=stores"],
  ["dm", "https://www.dm.hr/trgovine"],
  ["eurospin", "https://www.eurospin.hr/nase-poslovnice/"],
  ["ina", "https://www.ina.hr/trazilica-benzinskih-postaja/"],
  ["inovine", "https://www.inovine.hr/lokator-prodajnih-mjesta/"],
  ["kaufland", "https://www.kaufland.hr/usluge/pretraga-poslovnica.html"],
  ["konzum", "https://trgovine.konzum.hr/"],
  ["ktc", "https://www.ktc.hr/"],
  ["lidl", "https://www.lidl.hr/s/hr-HR/trazilica-trgovina/"],
  ["ntl", "https://www.ntl.hr/prodajna-mjesta"],
  ["petcentar", "https://www.pet-centar.hr/pages/lokacije"],
  ["petrol", "https://www.petrol.hr/prodajna-mjesta"],
  ["pivac", "https://pivac.hr/hr/prodajna-mjesta"],
  ["plodine", "https://www.plodine.hr/supermarketi"],
  ["ribola", "https://www.ribola.hr/"],
  ["roto", "https://www.roto-trgovina.hr/"],
  ["spar", "https://www.spar.hr/lokacije"],
  ["stanic", "https://www.stanic.hr/"],
  ["stridon", "https://stridon.hr/hr/distribucija/maloprodaja-4"],
  ["studenac", "https://www.studenac.hr/trgovine"],
  ["tifon", "https://pretrazivacpostaja.tifon.hr/hr"],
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
