import {
  sizeFromColumns,
  unitPriceIsPerPack,
  type IColumns,
} from "./column-size.js";
import {
  packCount,
  readPackSize,
  sizeFromQuantity,
  sizeInBase,
  type ISize,
} from "./size.js";

export type SizeSource = "name" | "quantity" | "unit_price" | "none";

export interface IChainProductText extends IColumns {
  name: string;
  barcode?: string | null;
  unitPriceSize: number | null;
}

// Name and unit price sizes agree within 3% for 91.7% of products (issue #871 research, 2026-12-13).
const AGREEMENT = 0.03;

export function agrees(size: ISize, implied: number): boolean {
  return Math.abs(size.amount - implied) / implied <= AGREEMENT;
}

/** The name's size, else the quantity column's; the chain's unit price picks between them and fills in when both fail. */
export function chooseSize(product: IChainProductText): {
  size: ISize | null;
  source: SizeSource;
} {
  const result = selectSize(product);
  if (
    result.size?.unit === "kom" &&
    /\b\d+\s*(?:PARI|PARA|PAR)\b/iu.test(product.name)
  )
    return { size: null, source: "none" };
  if (result.size?.unit === "kg") {
    const name = product.name.toLocaleUpperCase("hr");
    if (
      (result.size.amount > 100 && /^ŠUNKA\b/.test(name)) ||
      (result.size.amount < 0.001 &&
        /BAGET|JASTU[ČC]I[ĆC] SA SIROM|^KRUH\b/.test(name))
    )
      return { size: null, source: "none" };
  }
  return result;
}

function selectSize(product: IChainProductText): {
  size: ISize | null;
  source: SizeSource;
} {
  const name = product.name.toLocaleUpperCase("hr");
  if (
    product.barcode === "3856020236410" &&
    (name === "JUHA GOVEĐA S TJ. 65 G XXL" ||
      name === "GOVEĐA JUHA S TJ. 65G 3PAK, PODRAVKA")
  )
    return { size: { amount: 0.195, unit: "kg" }, source: "name" };
  if (product.chain === "zabac" && name === "COCA COLA ZERO 0,33ML LIM")
    return { size: { amount: 0.33, unit: "l" }, source: "name" };
  const stated = readPackSize(product.name);
  if (stated === "ambiguous") return { size: null, source: "none" };
  const quantity = sizeFromColumns(product);
  const unknown = { size: null, source: "none" } as const;

  // Retailers can repeat the same erroneous weight in all three fields.
  if (/^AGROTEKSTIL\b/.test(name) && /\d\s*[X×]\s*\d+\s*M\b/.test(name))
    return unknown;
  if (stated?.unit === "kg" && stated.amount > 100 && /^ŠUNKA\b/.test(name))
    return unknown;
  if (
    stated?.unit === "kg" &&
    stated.amount < 0.001 &&
    /BAGET|JASTU[ČC]I[ĆC] SA SIROM|^KRUH\b/.test(name)
  ) {
    const implied = product.unitPriceSize;
    if (
      implied &&
      unitPriceIsPerPack(product.chain) &&
      agrees({ amount: stated.amount * 1000, unit: "kg" }, implied)
    )
      return {
        size: { amount: stated.amount * 1000, unit: "kg" },
        source: "unit_price",
      };
    return unknown;
  }

  // These chains repeat the numeric amount in a column labelled as pieces.
  if (
    (product.chain === "pivac" || product.chain === "kaufland") &&
    (stated?.unit === "kg" || stated?.unit === "l") &&
    quantity?.unit === "kom" &&
    stated.amount === quantity.amount &&
    /VINO|GRAŠEVINA|VRANAC|SOK |PFANNER|BRAŠNO/.test(name)
  )
    return { size: stated, source: "name" };
  if (
    product.chain === "plodine" &&
    stated?.unit === "kg" &&
    /^CAJ .* (30|40) G TEA ADORO$/.test(name)
  )
    return { size: stated, source: "name" };

  // A price for one pouch must not replace the pack total.
  if (stated && stated.unit !== "m") {
    const count = packCount(name);
    const single = { amount: stated.amount / count, unit: stated.unit };
    if (
      count > 1 &&
      product.unitPriceSize &&
      agrees(single, product.unitPriceSize)
    )
      return { size: stated, source: "name" };
  }
  if (
    stated?.unit === "kom" &&
    quantity?.unit === "l" &&
    quantity.amount === stated.amount &&
    /\d\s*\/\s*1\b/.test(name) &&
    /\b(?:VINO|VRANAC|OCAT|ULJE)\b/.test(name)
  )
    return { size: quantity, source: "quantity" };
  if (
    stated?.unit === "kom" &&
    stated.amount === 25 &&
    product.unit?.toLowerCase() === "kg" &&
    /^ŠEĆER (?:TEREOS )?BIJ\.KRISTAL 25\/1$/.test(name)
  )
    return { size: { amount: 25, unit: "kg" }, source: "name" };

  const candidates: [ISize | null, SizeSource][] = [
    [stated, "name"],
    [quantity, "quantity"],
  ];
  const implied = unitPriceIsPerPack(product.chain)
    ? product.unitPriceSize
    : null;

  if (implied && implied > 0) {
    // Equal amounts can differ in unit (a 20 l bag sold as 20 pieces), so the unit column's own unit wins a tie.
    const column = sizeFromQuantity("1", product.unit)?.unit;
    const agreeing =
      candidates.find(
        ([size]) => size && agrees(size, implied) && size.unit === column,
      ) ?? candidates.find(([size]) => size && agrees(size, implied));
    if (agreeing) return { size: agreeing[0], source: agreeing[1] };

    const own = sizeInBase(implied, product.unit);
    if (own) return { size: own, source: "unit_price" };
  }

  const first = candidates.find(([size]) => size);

  return first
    ? { size: first[0], source: first[1] }
    : { size: null, source: "none" };
}
