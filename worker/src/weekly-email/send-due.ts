import { setTimeout } from "node:timers/promises";

import type pg from "pg";

import { claimNext, releaseWeek, type IWeeklyEmail } from "./claim-next.js";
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

// Long enough for the web app to come back from a restart.
const ASK_AGAIN_AFTER_MS = [10_000, 60_000];

/**
 * The web app sends each person's week under one key, which Resend honours for 24 hours, so asking again cannot send
 * twice. The first try may have gone out, so only an answer that settles it replaces "unclear" (docs/EMAIL.md).
 */
async function handOverUntilClear(
  email: IWeeklyEmail,
  handOver: HandOver,
  wait: (ms: number) => Promise<unknown>,
): Promise<HandOverOutcome> {
  const first = await handOver(email);

  if (first !== "unclear") return first;

  for (const ms of ASK_AGAIN_AFTER_MS) {
    await wait(ms);
    const again = await handOver(email);
    if (again === "sent" || again === "skipped") return again;
  }

  return first;
}

/** Hands over one person's email at a time, so whatever goes wrong costs one person at most. */
export async function sendDue(
  pool: pg.Pool,
  {
    handOver,
    now,
    wait = setTimeout,
  }: {
    handOver: HandOver;
    now?: Date;
    wait?: (ms: number) => Promise<unknown>;
  },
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

    const outcome = await handOverUntilClear(email, handOver, wait);
    counts[outcome] += 1;
    passedOver.push(email.userId);

    if (WAS_NOT_SENT.has(outcome)) await releaseWeek(pool, email);
    if (ENDS_THE_RUN.has(outcome)) return counts;
  }
}
