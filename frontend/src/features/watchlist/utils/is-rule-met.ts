import { WatchType, type WatchlistItemDto } from "@/lib/api/types";

// Percent of a price in cents is rarely exact in floating point, and a rule of 10% must accept exactly 10%.
const ROUNDING = 1e-9;

/** The price worker's rule (worker/src/alerts/judge-offer.ts), to colour the badge of each rule on its own. */
export function isRuleMet(
  rule: Pick<WatchlistItemDto, "watchType" | "thresholdValue">,
  usualCents: number,
  priceCents: number,
): boolean {
  const savedCents = usualCents - priceCents;

  if (savedCents <= 0) return false;

  const saved =
    rule.watchType === WatchType.percentage
      ? (savedCents / usualCents) * 100
      : savedCents / 100;

  return saved >= rule.thresholdValue - ROUNDING;
}
