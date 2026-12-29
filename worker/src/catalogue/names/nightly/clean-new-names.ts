import type pg from "pg";

import {
  askNames,
  MAX_REQUESTS_PER_DAY,
  type INamingOptions,
} from "./ask-names.js";
import { blockNight, readNight, saveNames } from "./night.js";
import { pendingProducts } from "./pending.js";

const DAILY_PRODUCTS = 5_000;

// Owner, 2026-12-29: under this share of passing answers, none of them are shown and the owner is told.
const LEAST_PASSING = 0.85;

// Owner, 2026-12-29: a day with fewer answers than this is never blocked; each bad name is still held.
const ENOUGH_TO_JUDGE = 300;

/**
 * Cleans new and renamed products, up to 5,000 a day. "idle" had nothing to do, "retry" got no answer and tries
 * again later, "failed" used the day's requests for nothing, "blocked" passed too few to show any and "saved"
 * wrote names the next search rebuild shows.
 */
export async function cleanNewNames(
  pool: pg.Pool,
  today: string,
  options: INamingOptions,
) {
  const night = await readNight(pool, today);
  const left = DAILY_PRODUCTS - night.passed - night.held;

  // Told again on every run of that day, so the alert stays on until a good day.
  if (night.blocked)
    return { outcome: "blocked", passed: 0, held: 0, removed: 0 } as const;

  if (night.requests >= MAX_REQUESTS_PER_DAY)
    return {
      // Answers that were all held are not a failure; only a day without any answer is.
      outcome: night.passed + night.held > 0 ? "idle" : "failed",
      passed: 0,
      held: 0,
    } as const;

  if (left <= 0) return { outcome: "idle", passed: 0, held: 0 } as const;

  const pending = await pendingProducts(pool, today, left);

  if (pending.length === 0)
    return { outcome: "idle", passed: 0, held: 0 } as const;

  const { answered, refused } = await askNames(pool, today, pending, options);
  const passed = answered.filter(({ verdict }) => verdict.held === null).length;
  const held = answered.length - passed;

  if (answered.length === 0) {
    if (refused) throw refused;

    // Said at once: after the day's last request there may be no later run to say it.
    const spent =
      (await readNight(pool, today)).requests >= MAX_REQUESTS_PER_DAY &&
      night.passed + night.held === 0;

    return { outcome: spent ? "failed" : "retry", passed, held } as const;
  }

  // The whole day is judged, the runs before this one too.
  const dayPassed = night.passed + passed;
  const dayAnswers = night.passed + night.held + answered.length;

  if (dayAnswers >= ENOUGH_TO_JUDGE && dayPassed < dayAnswers * LEAST_PASSING) {
    await blockNight(pool, today);
    if (refused) throw refused;

    return { outcome: "blocked", passed, held, removed: night.passed } as const;
  }

  await saveNames(pool, today, answered);
  if (refused) throw refused;

  return { outcome: "saved", passed, held } as const;
}
