import { sanitizeCoordinates } from "./croatia-bounds.js";
import { storeKey } from "./store-key.js";

/** Only OSM, address register (DGU) or person-confirmed places, never Google Maps coordinates; replace rather than delete an entry. */
export const PIN_OVERRIDES = new Map<string, { lat: number; lon: number }>([
  // Stanić Biograd: diskont.hr is 194 m off; OSM node 2432262893 "Stanić", 12 m off, checked 2026-10-24.
  [storeKey("stanic", "935"), { lat: 43.942276, lon: 15.4545024 }],
  // Gavranović Duga Resa: Geoapify 132 m off; OSM node 2175649707 "market Gavranović".
  [storeKey("gavranovic", "332"), { lat: 45.4477819, lon: 15.5015569 }],
  // NTL Jelisavac 37: ntl.hr shares one point for two stores; OSM node 4758389171 "NTL".
  [storeKey("ntl", "20552"), { lat: 45.5300831, lon: 18.1579383 }],
  // NTL Koška: ntl.hr's point is 273 m off; centre of OSM way 1474840158 (NTL, N. Š. Zrinskog 3).
  [storeKey("ntl", "20324"), { lat: 45.5452705, lon: 18.2868595 }],
  // NTL Arslanovci: ntl.hr's point is 54 m off; OSM node 9001375947 (NTL, Njemačka ulica 1).
  [storeKey("ntl", "20345"), { lat: 45.3336712, lon: 17.6834783 }],
  // Gavranović Hrvatska Kostajnica: G. Lederera 27 is far apart in the register; OSM node 12724057283.
  [storeKey("gavranovic", "311"), { lat: 45.2289262, lon: 16.5361268 }],
  // Gavranović Netretić: the register has Netretić 4 in far-apart places; OSM node 9676940071 "Gavranović Maret".
  [storeKey("gavranovic", "519"), { lat: 45.5079844, lon: 15.4146165 }],
  // Gavranović Krnjak: the register's point is a bakery 69 m east; OSM node 1434059889 "Market Gavranović".
  [storeKey("gavranovic", "402"), { lat: 45.3377235, lon: 15.6089138 }],
  // Gavranović Gažanski trg, Karlovac: OSM way 83376926, as Google agrees; its fixme says 14 or 8.
  [storeKey("gavranovic", "457"), { lat: 45.4966094, lon: 15.5575964 }],
  // NTL Bužanova 36, Zagreb: ntl.hr's point is 157 m off; OSM node 5576855520 "NTL".
  [storeKey("ntl", "10108"), { lat: 45.8122334, lon: 16.00583 }],
  // NTL Dunav, Dalj: ntl.hr's point is 2.2 km off; centre of OSM way 295744308 (NTL, B. J. Jelačića 19).
  [storeKey("ntl", "20212"), { lat: 45.4862915, lon: 18.9832299 }],
  // NTL Horvatova 38, Slavonski Brod: a unit in the city market; centre of OSM way 69231960 "Gradska tržnica".
  [storeKey("ntl", "20350"), { lat: 45.1543054, lon: 18.0224794 }],
  // NTL Požega: ntl.hr's point is 320 m off; OSM entrance node 9992673674 (Ulica Vanje Radauša 10).
  [storeKey("ntl", "20374"), { lat: 45.331753, lon: 17.6631576 }],
  // NTL Vesna, Dopsin: ntl.hr's point is in Koritna; OSM node 534798152 "NTL".
  [storeKey("ntl", "20538"), { lat: 45.4514638, lon: 18.5591966 }],
  // NTL Sesvete Ludbreške: centre of OSM way 1112299597, still named Kitro, whose stores NTL took over in 2024.
  [storeKey("ntl", "33061"), { lat: 46.286143, lon: 16.6490272 }],
  // Tommy Jezera: centre of OSM way 837951774 (Tommy, Donji Put 2A).
  [storeKey("tommy", "10316"), { lat: 43.7895493, lon: 15.6304195 }],
  // Ribola 19 Solin: register point for Ul. Svetog Nikole 16A, at the shop a map listing shows.
  [storeKey("ribola", "0019"), { lat: 43.542213, lon: 16.4741653 }],
  // NTL Bella, Belišće: register point for M. Gupca 59; ntl.hr put it in Bistrinci.
  [storeKey("ntl", "20506"), { lat: 45.683123, lon: 18.3980323 }],
  // NTL Breza: register point for Osječka 87, 18 m from ntl.hr's own.
  [storeKey("ntl", "20574"), { lat: 45.5338641, lon: 18.1958995 }],
  // NTL Natren, Osijek: register point for M. Divalta 228, 26 m from ntl.hr's own.
  [storeKey("ntl", "20584"), { lat: 45.548504, lon: 18.7230989 }],
  // NTL Ban, Osijek: register point for Trg B. J. Jelačića 28.
  [storeKey("ntl", "20586"), { lat: 45.5553352, lon: 18.7173896 }],
  // NTL Sladojevci: register point for M. Gupca 6; ntl.hr put it in Slatina.
  [storeKey("ntl", "20606"), { lat: 45.7250808, lon: 17.6569062 }],
  // NTL Ernestinovo: register point for V. Nazora 62; ntl.hr put it in Laslovo.
  [storeKey("ntl", "20641"), { lat: 45.4524718, lon: 18.6577339 }],
  // NTL Valpovo: register point for J. J. Strossmayera 92; ntl.hr put it in Čepin.
  [storeKey("ntl", "20706"), { lat: 45.6673257, lon: 18.4153069 }],
  // NTL Varaždin: register point for Dravska 15; ntl.hr put it in Svibovec Podravski.
  [storeKey("ntl", "32046"), { lat: 46.3195317, lon: 16.3458954 }],
  // NTL Vuka: register point for Osječka 72; ntl.hr put it in Čokadinci.
  [storeKey("ntl", "20342"), { lat: 45.4385658, lon: 18.5063286 }],
  // NTL Revita 2, Osijek: register point for Srijemska 155 (the price file says 0).
  [storeKey("ntl", "20221"), { lat: 45.5438776, lon: 18.718854 }],
  // NTL Ladimirevci: register point for B. Radića 9.
  [storeKey("ntl", "20218"), { lat: 45.6256436, lon: 18.4435232 }],
  // Stridon Dugo Selo: register point for Zagrebačka 108, confirmed by the owner in issue #261.
  [storeKey("stridon", "Prod.03"), { lat: 45.8093428, lon: 16.2158589 }],
  // NTL Roko, Osijek: register point for Strossmayerova 75-77; OSM node 3790525216 "NTL", 29 m off.
  [storeKey("ntl", "20587"), { lat: 45.5637766, lon: 18.6677717 }],
  // NTL Donja Vrba: register point; OSM node 3878597823 "NTL - Vrba", 17 m off.
  [storeKey("ntl", "20674"), { lat: 45.1658146, lon: 18.1063878 }],
  // NTL Marjančaci: register point for Matije Gupca 18, 11 m from ntl.hr's own.
  [storeKey("ntl", "20686"), { lat: 45.6331779, lon: 18.3925942 }],
  // NTL Oprisavci: register point; NTL sign on the shop in a Panoramax street photo (2026-09).
  [storeKey("ntl", "20577"), { lat: 45.1445831, lon: 18.2160786 }],
  // Gavranović Rečica: OSM node 4271047298; Gavranović sign in a Panoramax street photo (2024-10).
  [storeKey("gavranovic", "507"), { lat: 45.5103187, lon: 15.664722 }],
  // Stanić Dubrovnik Čibača: register point, at the shop a map listing shows; diskont.hr is 120 m off.
  [storeKey("stanic", "8631"), { lat: 42.6312138, lon: 18.1654447 }],
  // Boso confirmed these five shops. Use register or OSM points where the shop has one.
  // Bošnjaci 4: DGU 2188279665, Trg fra. Bernardina - Tome Leakovića 9/1.
  [storeKey("boso", "BOŠNJACI 4"), { lat: 45.0501657, lon: 18.7557797 }],
  // Sena: OSM node 2511662260, 14 m from Boso's own point in block 4.
  [storeKey("boso", "Slavonski Brod"), { lat: 45.1572277, lon: 18.0316773 }],
  // Trnava: DGU 2189146568, Ivana Meštrovića 1, 15 m from Boso's own point.
  [storeKey("boso", "TRNAVA"), { lat: 45.2594103, lon: 18.2544908 }],
  // Vinogorje: Boso's locator point for Vinogorska 2, checked against the shop photo.
  [storeKey("boso", "VINOGORJE"), { lat: 45.1825171, lon: 17.9954503 }],
  // Vrbanja 3: DGU 2188266344, Kneza Ljudevita Posavskog 1, 12 m from Boso's point.
  [storeKey("boso", "VRBANJA 3"), { lat: 44.9818644, lon: 18.9281554 }],
]);

/** The override's point, when it passes the same checks as every source. */
export function usableOverride(
  overrides: Map<string, { lat: number; lon: number }>,
  key: string,
): { lat: number; lon: number } | null {
  const override = overrides.get(key);

  return override ? sanitizeCoordinates(override.lat, override.lon) : null;
}
