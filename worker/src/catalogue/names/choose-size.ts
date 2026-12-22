import {
  sizeFromColumns,
  unitPriceIsPerPack,
  type IColumns,
} from "./column-size.js";
import {
  sizeFromName,
  sizeFromQuantity,
  sizeInBase,
  type ISize,
} from "./size.js";

export type SizeSource = "name" | "quantity" | "unit_price" | "none";

export interface IChainProductText extends IColumns {
  name: string;
  unitPriceSize: number | null;
}

// Name and unit price sizes agree within 3% for 91.7% of products (issue #871 research, 2026-12-13).
const AGREEMENT = 0.03;

function agrees(size: ISize, implied: number): boolean {
  return Math.abs(size.amount - implied) / implied <= AGREEMENT;
}

/** The name's size, else the quantity column's; the chain's unit price picks between them and fills in when both fail. */
export function chooseSize(product: IChainProductText): {
  size: ISize | null;
  source: SizeSource;
} {
  const candidates: [ISize | null, SizeSource][] = [
    [sizeFromName(product.name), "name"],
    [sizeFromColumns(product), "quantity"],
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
