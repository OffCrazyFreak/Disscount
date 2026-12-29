import { sizeFromQuantity } from "../size.js";
import type { IAnswer } from "./parse-answers.js";
import type { IStoreRow } from "./prompt.js";
import { normalizeSize } from "./tidy-name.js";

// #920 verified these Müller titles as retail packs. The same factors in other titles may describe cases.
const MUELLER_PACKS = new Map<
  string,
  {
    retailer: string;
    brand: string;
    name: string;
    display?: string;
  }
>([
  [
    "HIPP BABYSANFT VLA. MARA 2U1 ČIŠĆE.& 5X48 K.",
    {
      retailer: "HIPP",
      brand: "HiPP",
      name: "Vlažne maramice Babysanft 2u1",
      display: "Vlažne maramice Babysanft 2u1 za čišćenje",
    },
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
    {
      retailer: "WATER",
      brand: "WaterWipes",
      name: "Vlažne maramice",
      display: "Water Wipes vlažne maramice",
    },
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

  const identity = packIdentity(answer.name, pack);
  const total = Number(pack[1]) * Number(pack[2]);
  if (
    (identity !== expected.name && identity !== expected.display) ||
    answer.brand.trim() !== expected.brand
  )
    return null;
  if (!matchesTotal(row, answer.size, ruleSize, total)) return null;
  return (expected.display ?? expected.name) + pack[0].toLowerCase();
}

function packIdentity(name: string, pack: RegExpExecArray) {
  const proposed = name.trim().replace(/\s+/g, " ");
  const supplied = /\s*,?\s+(\d+)\s*[x×]\s*(\d+)\s*(?:k\.|kom(?:ada)?)$/i.exec(
    proposed,
  );
  if (supplied && (supplied[1] !== pack[1] || supplied[2] !== pack[2]))
    return null;
  return supplied ? proposed.slice(0, supplied.index) : proposed;
}

function matchesTotal(
  row: IStoreRow,
  supplied: string,
  ruleSize: string,
  total: number,
) {
  const size = `${total} kom`;
  if (
    !/^\s*\d+\s*kom\s*$/i.test(supplied) ||
    normalizeSize(supplied) !== size ||
    (ruleSize && ruleSize !== size)
  )
    return false;
  if (!row.quantity?.trim()) return true;
  const quantity = sizeFromQuantity(row.quantity, row.unit);
  return quantity?.unit === "kom" && quantity.amount === total;
}
