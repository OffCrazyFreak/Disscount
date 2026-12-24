import type pg from "pg";

import { claimNext, releaseWeek } from "./claim-next.js";
import type { HandOver, HandOverOutcome } from "./hand-over.js";

export type SendCounts = Record<HandOverOutcome, number>;

const WAS_NOT_SENT = new Set<HandOverOutcome>([
  "later",
  "full",
  "failed",
  "refused",
  "unreachable",
]);

// The next person would get the same answer, or lose their week to a web app that hangs.
const ENDS_THE_RUN = new Set<HandOverOutcome>([
  "full",
  "refused",
  "unreachable",
  "unclear",
]);

/** Hands over one person's email at a time, so whatever goes wrong costs one person at most. */
export async function sendDue(
  pool: pg.Pool,
  { handOver, now }: { handOver: HandOver; now?: Date },
): Promise<SendCounts> {
  const counts: SendCounts = {
    sent: 0,
    skipped: 0,
    later: 0,
    full: 0,
    failed: 0,
    refused: 0,
    unreachable: 0,
    unclear: 0,
  };
  const passedOver: string[] = [];

  for (;;) {
    // Read again each time, so a long run stops at 21:00 too.
    const email = await claimNext(pool, { now: now ?? new Date(), passedOver });

    if (!email) return counts;

    const outcome = await handOver(email);
    counts[outcome] += 1;
    passedOver.push(email.userId);

    if (WAS_NOT_SENT.has(outcome)) await releaseWeek(pool, email);
    if (ENDS_THE_RUN.has(outcome)) return counts;
  }
}
