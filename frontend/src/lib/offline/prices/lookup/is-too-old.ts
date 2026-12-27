import type { IHeldPrices } from "@/lib/offline/prices/files/price-files-store";

const SHOWN_FOR_MS = 14 * 24 * 60 * 60 * 1000;

// Prices of a phone that could not update for weeks would mislead more than none.
export function isTooOld({ day }: IHeldPrices): boolean {
  return Date.now() - Date.parse(day) > SHOWN_FOR_MS;
}
