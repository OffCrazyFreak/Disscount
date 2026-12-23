import type { IJudgement } from "./judge-offer.js";
import { daysBetween } from "./days.js";

export interface IOfferState {
  onOffer: boolean;
  lastAlertCents: number | null;
  lastAlertOn: string | null;
}

// Within an offer only a clearly lower price is news again, and a price jumping around the limit stays quiet for a week.
const LOWER_AGAIN = 0.95;
const QUIET_DAYS = 7;

/** A new watch, or one whose rules or shops changed: an offer already running is noted and never announced. */
export function startState(judged: IJudgement, day: string): IOfferState {
  const onOffer = judged.offerChains.length > 0;

  return {
    onOffer,
    lastAlertCents: onOffer ? judged.best!.avgCents : null,
    lastAlertOn: onOffer ? day : null,
  };
}

/** One alert per offer: when it starts, at the earliest 7 days after the last one, or at any time at 5% lower. */
export function nextState(
  previous: IOfferState,
  judged: IJudgement,
  day: string,
): { state: IOfferState; isAlert: boolean } {
  // A day out of stock neither ends an offer nor starts one, or its return would be announced as news.
  if (!judged.best) return { state: previous, isAlert: false };

  const onOffer = judged.offerChains.length > 0;
  const { lastAlertCents, lastAlertOn } = previous;

  if (!onOffer) return { state: { ...previous, onOffer }, isAlert: false };

  const cents = judged.best.avgCents;
  const isFirst = lastAlertCents === null || lastAlertOn === null;
  const isLower = !isFirst && cents <= lastAlertCents * LOWER_AGAIN;
  const isNewOffer =
    !previous.onOffer &&
    (isFirst || daysBetween(lastAlertOn, day) >= QUIET_DAYS);

  if (!isLower && !isNewOffer) {
    return { state: { ...previous, onOffer }, isAlert: false };
  }

  return {
    state: { onOffer, lastAlertCents: cents, lastAlertOn: day },
    isAlert: true,
  };
}
