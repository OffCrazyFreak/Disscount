import { sizeFromName, sizeFromQuantity, type ISize } from "./size.js";

export interface IColumns {
  chain: string;
  unit: string | null;
  quantity: string | null;
}

// Metro's quantity and unit price are for a case or its shipping weight, and Jadranka's quantity is 1 divided by the
// size (dev, 2026-12-21).
const MISLEADING_QUANTITY = new Set(["metro", "jadranka_trgovina"]);
const MISLEADING_UNIT_PRICE = new Set(["metro"]);

/** The size a chain's unit and quantity columns state, read the way that chain fills them in. */
export function sizeFromColumns({
  chain,
  unit,
  quantity,
}: IColumns): ISize | null {
  if (MISLEADING_QUANTITY.has(chain)) return null;

  // Lidl writes the pack in the unit column ("500g", "6x100ml") and the item's weight in the quantity.
  if (chain === "lidl")
    return /^\d/.test(unit ?? "") ? sizeFromName(unit!) : null;

  return sizeFromQuantity(quantity, unit);
}

/** Whether price over unit price is the size of what the shopper buys at this chain. */
export function unitPriceIsPerPack(chain: string): boolean {
  return !MISLEADING_UNIT_PRICE.has(chain);
}
