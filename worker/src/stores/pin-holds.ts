import { storeKey } from "./store-key.js";

/** No checked point can fix these yet, so the pin stays hidden until a person confirms the place in issue #261. */
export const PIN_HOLDS = new Set<string>([
  // ntl.hr's own coordinates for these are wrong or doubtful.
  storeKey("ntl", "10104"),
  storeKey("ntl", "20249"),
  storeKey("ntl", "20317"),
  storeKey("ntl", "20322"),
  storeKey("ntl", "20325"),
  storeKey("ntl", "20339"),
  storeKey("ntl", "20353"),
  storeKey("ntl", "20363"),
  storeKey("ntl", "20502"),
  storeKey("ntl", "20507"),
  storeKey("ntl", "20590"),
  storeKey("ntl", "20710"),
  storeKey("ntl", "34026"),
  // The sync never revisits a saved pin, so a hold is what hides these.
  storeKey("gavranovic", "405"),
  storeKey("gavranovic", "431"),
  storeKey("gavranovic", "443"),
  storeKey("gavranovic", "477"),
  storeKey("gavranovic", "495"),
  storeKey("gavranovic", "516"),
  storeKey("ntl", "20681"),
  storeKey("ntl", "33119"),
  storeKey("stridon", "Prod.81"),
  // Vir: permanently closed on Google; another shop trades at the address.
  storeKey("gavranovic", "474"),
  // Novska: the geocoded point and the chain's listing disagree.
  storeKey("stridon", "Prod.47"),
  // Sela: the pin was far from the listed address and the replacement still needs storefront evidence.
  storeKey("trgovina-krk", "126150"),
  // Dolac: permanently closed on Google; the chain's own store list is stale.
  storeKey("zabac", "PJ-6"),
  // Pin belongs to a neighbouring shop and no replacement point is solid enough yet (audit 2026-12-27).
  storeKey("ribola", "005"),
  storeKey("pivac", "T377"),
  storeKey("pivac", "T424"),
  storeKey("trgocentar", "P021"),
  storeKey("trgovina-krk", "121312"),
  storeKey("trgovina-krk", "125165"),
]);
