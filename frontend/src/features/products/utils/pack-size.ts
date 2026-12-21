import { formatQuantity } from "@/utils/format/strings";

const UNITS = new Set(["kg", "l", "kom", "m"]);

/** A pack size in the reader's number format, "0,5 l" in Croatian, with the unit in their language where we know it. */
export function formatPackSize(
  quantity: string,
  unit: string,
  locale: string,
  unitLabel: (unit: "kg" | "l" | "kom" | "m") => string,
): string {
  const amount = Number(quantity);
  const shown = Number.isFinite(amount)
    ? amount.toLocaleString(locale, { maximumFractionDigits: 3 })
    : formatQuantity(quantity);

  return `${shown} ${UNITS.has(unit) ? unitLabel(unit as "kg" | "l" | "kom" | "m") : unit}`;
}

/** The unit in the reader's language where we know it, for "0,89 €/l". */
export function packUnitLabel(
  unit: string,
  unitLabel: (unit: "kg" | "l" | "kom" | "m") => string,
): string {
  return UNITS.has(unit) ? unitLabel(unit as "kg" | "l" | "kom" | "m") : unit;
}
