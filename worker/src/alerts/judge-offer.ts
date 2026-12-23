import type { ChainDays, IChainPrice } from "./chain-days.js";

export interface IRule {
  type: "PERCENTAGE" | "ABSOLUTE";
  threshold: number;
}

export interface IJudgement {
  best: (IChainPrice & { chain: string }) | null;
  usualCents: number | null;
  /** Chains where a rule is true, cheapest first; an offer runs while there is one. */
  offerChains: string[];
}

/** The days before a day that make its usual price (owner, 2026-12-23: 30 days). */
export const USUAL_DAYS = 30;

const MIN_PRICED_DAYS = 14;

// Percent of a price in cents is rarely exact in floating point, and a rule of 10% must accept exactly 10%.
const ROUNDING = 1e-9;

function middle(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 1
    ? sorted[half]!
    : Math.round((sorted[half - 1]! + sorted[half]!) / 2);
}

function bestOn(chains: ChainDays, day: number) {
  let best: IJudgement["best"] = null;

  for (const [chain, prices] of chains) {
    const price = prices[day];

    if (price && (!best || price.avgCents < best.avgCents)) {
      best = { chain, ...price };
    }
  }

  return best;
}

function isRuleTrue(rule: IRule, usualCents: number, priceCents: number) {
  const savedCents = usualCents - priceCents;

  if (savedCents <= 0) return false;

  const saved =
    rule.type === "PERCENTAGE"
      ? (savedCents / usualCents) * 100
      : savedCents / 100;

  return saved >= rule.threshold - ROUNDING;
}

/**
 * Whether a product is cheaper than usual on a day, at the chains given. `day` indexes the chains' prices, and the
 * usual price is the middle of the best prices of the 30 days before it, so one odd day changes nothing.
 */
export function judgeOffer(
  chains: ChainDays,
  rules: IRule[],
  day: number,
): IJudgement {
  const best = bestOn(chains, day);
  const before: number[] = [];

  for (let past = Math.max(0, day - USUAL_DAYS); past < day; past++) {
    const price = bestOn(chains, past);

    if (price) before.push(price.avgCents);
  }

  const usualCents = before.length >= MIN_PRICED_DAYS ? middle(before) : null;

  if (!best || usualCents === null)
    return { best, usualCents, offerChains: [] };

  const offerChains = [...chains]
    .flatMap(([chain, prices]) => {
      const cents = prices[day]?.avgCents;

      return cents !== undefined &&
        rules.some((rule) => isRuleTrue(rule, usualCents, cents))
        ? [{ chain, cents }]
        : [];
    })
    .toSorted((a, b) => a.cents - b.cents || a.chain.localeCompare(b.chain))
    .map(({ chain }) => chain);

  return { best, usualCents, offerChains };
}
