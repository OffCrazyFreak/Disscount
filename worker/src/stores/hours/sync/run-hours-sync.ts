import type pg from "pg";

import { tryHoursLock } from "../../../db/run-lock.js";
import { log } from "../../../log.js";
import { readStores } from "../../pin-repository.js";
import { saveCompactHours } from "../compact/save-compact-hours.js";
import { croatianHolidaysBetween } from "../croatian-holidays.js";
import { addDays, isoWeekday, SUNDAY, zagrebClock } from "../zagreb-clock.js";
import { runChainSources } from "./chain-step.js";
import {
  createHoursRepository,
  type HoursRepository,
} from "./hours-repository.js";
import { runLinkCheck } from "./link-check.js";
import { runOsmStep } from "./osm-step.js";

type HoursJobName = "template" | "overlay" | "links";

interface IHoursJob {
  name: HoursJobName;
  everyHours: number;
  /** Days of the week the job may run, Monday 0; every day when left out. */
  weekdays?: (weekday: number) => boolean;
  run(
    pool: pg.Pool,
    repository: HoursRepository,
    today: string,
    signal: AbortSignal,
  ): Promise<void>;
}

const THURSDAY = 3;

const RETRY_AFTER_FAILURE_HOURS = 3;

// A run is mostly paced page requests; anything past this is stuck.
const JOB_TIMEOUT_MS = 90 * 60 * 1000;

function sundayOrHoliday(today: string) {
  const holidays = new Set(croatianHolidaysBetween(today, addDays(today, 14)));

  return (date: string) => isoWeekday(date) === SUNDAY || holidays.has(date);
}

// Before the first import, or after a restore, there is nothing to match yet; failing keeps the job due for the next run.
async function storesToMatch(pool: pg.Pool) {
  const stores = await readStores(pool);

  if (stores.length === 0) throw new Error("no stores in the price data yet");

  return stores;
}

const JOBS: IHoursJob[] = [
  // Weekly: templates rarely change, and two missed weeks mark data stale.
  {
    name: "template",
    everyHours: 7 * 24,
    async run(pool, repository, today, signal) {
      const stores = await storesToMatch(pool);
      const covered = await runChainSources(
        repository,
        "template",
        stores,
        sundayOrHoliday(today),
        signal,
      );

      await runOsmStep(repository, stores, covered, signal);
    },
  },
  // Daily from Thursday to Saturday: chains announce a working Sunday a few days ahead.
  {
    name: "overlay",
    everyHours: 20,
    weekdays: (weekday) => weekday >= THURSDAY && weekday !== SUNDAY,
    async run(pool, repository, today, signal) {
      await runChainSources(
        repository,
        "overlay",
        await storesToMatch(pool),
        sundayOrHoliday(today),
        signal,
      );
      await repository.deleteOverlaysBefore(addDays(today, -7));
    },
  },
  // Weekly like the template, as the owner's plan set the link check's schedule.
  {
    name: "links",
    everyHours: 7 * 24,
    async run(_pool, repository, _today, signal) {
      await runLinkCheck(repository, signal);
    },
  },
];

async function isDue(pool: pg.Pool, job: IHoursJob): Promise<boolean> {
  // A run that died never finished, so the next run tries again; a failed one retries after a few hours, not a week.
  const result = await pool.query<{ due: boolean }>(
    `SELECT coalesce((SELECT finished_at < started_at OR finished_at < now() - make_interval(hours => $2)
                             OR (last_error IS NOT NULL AND finished_at < now() - make_interval(hours => $3))
                      FROM prices.store_hours_job WHERE job = $1), true) AS due`,
    [job.name, job.everyHours, RETRY_AFTER_FAILURE_HOURS],
  );

  return result.rows[0]!.due;
}

async function dueJob(pool: pg.Pool, today: string): Promise<IHoursJob | null> {
  const weekday = isoWeekday(today);

  for (const job of JOBS) {
    if (job.weekdays && !job.weekdays(weekday)) continue;
    if (await isDue(pool, job)) return job;
  }

  return null;
}

// Starting keeps the last finish, so the backend still calls the hours complete while a rerun goes.
async function runJob(
  pool: pg.Pool,
  job: IHoursJob,
  today: string,
): Promise<void> {
  await pool.query(
    `INSERT INTO prices.store_hours_job (job, started_at) VALUES ($1, now())
     ON CONFLICT (job) DO UPDATE SET started_at = now()`,
    [job.name],
  );

  let failure: string | null = null;

  try {
    await job.run(
      pool,
      createHoursRepository(pool),
      today,
      AbortSignal.timeout(JOB_TIMEOUT_MS),
    );
  } catch (error) {
    failure = String(error);
    log.warn("store hours job failed", { job: job.name, error: failure });
  } finally {
    await pool.query(
      "UPDATE prices.store_hours_job SET finished_at = now(), last_error = $2 WHERE job = $1",
      [job.name, failure],
    );
  }
}

/** One due job per run, after the pins, so no run crawls more than one job; the next half hour takes the next job. */
export async function syncHours(pool: pg.Pool): Promise<void> {
  const lock = await tryHoursLock(pool);

  if (!lock) return;

  try {
    const today = zagrebClock(new Date()).date;
    const job = await dueJob(pool, today);

    if (job) await runJob(pool, job, today);

    // Every run, so the days it covers move on and a chain switched off is gone within the half hour.
    await saveCompactHours(pool, new Date());
  } finally {
    await lock.release();
  }
}
