import type { IHeldPrices } from "@/lib/offline/prices/files/price-files-store";

const DAY_MS = 24 * 60 * 60 * 1000;

export function priceDay(date: Date) {
  return Math.floor(date.getTime() / DAY_MS);
}

// Prices of a phone that could not update for weeks would mislead more than none.
export function isTooOld({ day }: Pick<IHeldPrices, "day">): boolean {
  const date = Date.parse(day);
  return !Number.isFinite(date) || Date.now() - date >= 14 * DAY_MS;
}
