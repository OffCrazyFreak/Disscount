import type { HoursSource } from "@/lib/api/schemas";

/** Turning a chain off stops reading its site and hides its hours, honouring a request to stop. */
export const HOURS_CHAINS: Record<
  string,
  { enabled: boolean; finderUrl: string }
> = {
  bakmaz: { enabled: true, finderUrl: "https://www.bakmaz.hr/prodajna-mjesta" },
  bipa: { enabled: true, finderUrl: "https://bipa.hr/poslovnice/" },
  boso: { enabled: true, finderUrl: "https://www.boso.hr/" },
  boskovic: {
    enabled: true,
    finderUrl: "https://slavonija-boskovic.hr/poslovnice/",
  },
  branka: { enabled: true, finderUrl: "https://www.branka.hr/" },
  djelo: { enabled: true, finderUrl: "https://djelo.hr/prodavaonice/" },
  djelo_vodice: {
    enabled: true,
    finderUrl: "https://djelo-vodice.hr/?page=stores",
  },
  dm: { enabled: true, finderUrl: "https://www.dm.hr/trgovine" },
  eurospin: {
    enabled: true,
    finderUrl: "https://www.eurospin.hr/nase-poslovnice/",
  },
  ina: {
    enabled: true,
    finderUrl: "https://www.ina.hr/trazilica-benzinskih-postaja/",
  },
  inovine: {
    enabled: true,
    finderUrl: "https://www.inovine.hr/lokator-prodajnih-mjesta/",
  },
  kaufland: {
    enabled: true,
    finderUrl: "https://www.kaufland.hr/usluge/pretraga-poslovnica.html",
  },
  konzum: { enabled: true, finderUrl: "https://trgovine.konzum.hr/" },
  ktc: { enabled: true, finderUrl: "https://www.ktc.hr/" },
  lidl: {
    enabled: true,
    finderUrl: "https://www.lidl.hr/s/hr-HR/trazilica-trgovina/",
  },
  ntl: { enabled: true, finderUrl: "https://www.ntl.hr/prodajna-mjesta" },
  petcentar: {
    enabled: true,
    finderUrl: "https://www.pet-centar.hr/pages/lokacije",
  },
  petrol: { enabled: true, finderUrl: "https://www.petrol.hr/prodajna-mjesta" },
  pivac: { enabled: true, finderUrl: "https://pivac.hr/hr/prodajna-mjesta" },
  plodine: { enabled: true, finderUrl: "https://www.plodine.hr/supermarketi" },
  ribola: { enabled: true, finderUrl: "https://www.ribola.hr/" },
  roto: { enabled: true, finderUrl: "https://www.roto-trgovina.hr/" },
  spar: { enabled: true, finderUrl: "https://www.spar.hr/lokacije" },
  stanic: { enabled: true, finderUrl: "https://www.stanic.hr/" },
  stridon: {
    enabled: true,
    finderUrl: "https://stridon.hr/hr/distribucija/maloprodaja-4",
  },
  studenac: { enabled: true, finderUrl: "https://www.studenac.hr/trgovine" },
  tifon: { enabled: true, finderUrl: "https://pretrazivacpostaja.tifon.hr/hr" },
  tommy: { enabled: true, finderUrl: "https://www.tommy.hr/prodavaonice" },
  trgocentar: { enabled: true, finderUrl: "https://www.trgocentar.com/" },
  "trgovina-krk": {
    enabled: true,
    finderUrl: "https://www.trgovina-krk.hr/",
  },
};

// OpenStreetMap data is ODbL and not scraped from a chain, so it stays on for a chain whose own source is off.
const OSM_HOURS_ENABLED = true;

export function isHoursSourceEnabled(
  chain: string,
  source: HoursSource,
): boolean {
  return source === "osm"
    ? OSM_HOURS_ENABLED
    : (HOURS_CHAINS[chain]?.enabled ?? false);
}
