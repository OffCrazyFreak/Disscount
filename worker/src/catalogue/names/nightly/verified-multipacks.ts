import { sizeFromQuantity } from "../size.js";
import type { IAnswer } from "./parse-answers.js";
import type { IStoreRow } from "./prompt.js";
import { normalizeSize } from "./tidy-name.js";

// #920 verified these Müller titles as retail packs. The same factors in other titles may describe cases.
const MUELLER_PACKS = new Map([
  [
    "HIPP BABYSANFT VLA. MARA 2U1 ČIŠĆE.& 5X48 K.",
    { retailer: "HIPP", brand: "HiPP", name: "Vlažne maramice Babysanft 2u1" },
  ],
  [
    "FIRE MAX ŠIBICE 42 mm 10 x 40 KOMADA",
    { retailer: "FIRE", brand: "Fire Max", name: "Šibice 42 mm" },
  ],
  [
    "FIRE MAX ŠIBICE 55 mm 3 x 100 KOMADA",
    { retailer: "FIRE", brand: "Fire Max", name: "Šibice 55 mm" },
  ],
  [
    "WATER WIPES VLAŽNE MARAMICE 3 x 48 KOMADA",
    { retailer: "WATER", brand: "WaterWipes", name: "Vlažne maramice" },
  ],
]);

const PIECE_PACK_SUFFIX = /\s+(\d+)\s*x\s*(\d+)\s*(?:K\.|KOMADA)$/i;

// Only the title and brand survive publication, so keep both factors in the title.
export function verifiedPackTitle(
  variants: IStoreRow[],
  answer: IAnswer,
  ruleSize: string,
) {
  const [row] = variants;
  if (variants.length !== 1 || row?.chain !== "mueller" || row.unit !== "kom")
    return undefined;

  const title = row.name ?? "";
  const expected = MUELLER_PACKS.get(title);
  if (!expected || row.brand !== expected.retailer) return undefined;

  const pack = PIECE_PACK_SUFFIX.exec(title);
  if (!pack || Number(pack[1]) !== answer.packs) return null;

  const total = Number(pack[1]) * Number(pack[2]);
  const size = `${total} kom`;
  const suffix = pack[0].toLowerCase();
  const proposed = answer.name.trim().replace(/\s+/g, " ");
  const supplied = /\s*,?\s+(\d+)\s*[x×]\s*(\d+)\s*(?:k\.|kom(?:ada)?)$/i.exec(
    proposed,
  );
  if (supplied && (supplied[1] !== pack[1] || supplied[2] !== pack[2]))
    return null;
  const identity = supplied ? proposed.slice(0, supplied.index) : proposed;
  if (
    identity !== expected.name ||
    answer.brand.trim() !== expected.brand ||
    !/^\s*\d+\s*kom\s*$/i.test(answer.size) ||
    normalizeSize(answer.size) !== size ||
    (ruleSize && ruleSize !== size)
  )
    return null;

  if (row.quantity?.trim()) {
    const quantity = sizeFromQuantity(row.quantity, row.unit);
    if (quantity?.unit !== "kom" || quantity.amount !== total) return null;
  }

  return expected.name + suffix;
}
