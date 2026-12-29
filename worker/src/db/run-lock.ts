import type pg from "pg";

import { log } from "../log.js";

// Any constant shared by every writer of the prices schema; Postgres advisory locks are keyed by a number.
const PRICES_WRITE_LOCK = 7742;

// Store pins write only their own columns and tables, so their daily lookup never holds an import back.
const STORE_PINS_LOCK = 7743;

// Opening hours write only their own tables, and a weekly crawl runs over an hour.
const STORE_HOURS_LOCK = 7744;

// Price alerts write only their own tables in the app schema.
const PRICE_ALERTS_LOCK = 7745;

// Push sends what the alerts found, and a long send may not hold the next search back.
const PUSH_LOCK = 7746;

// The weekly email waits on the web app, which may not hold push back.
const WEEKLY_EMAIL_LOCK = 7747;

// A manual backup may not clean up after, or between the uploads of, the scheduled one.
const HISTORY_BACKUP_LOCK = 7748;

// A manual run and cron share one search preparation file and request budget.
const SEARCH_PREPARATION_LOCK = 7749;

// A naming run takes minutes, and only one may spend the day's requests at a time.
const NAMING_LOCK = 7750;

export interface IRunLock {
  client: pg.PoolClient;
  signal: AbortSignal;
  release(): Promise<void>;
}

async function acquire(
  pool: pg.Pool,
  sql: string,
  key = PRICES_WRITE_LOCK,
): Promise<IRunLock | null> {
  const client = await pool.connect();
  const controller = new AbortController();

  // A checked-out client has no pool error listener, so a dropped connection would crash the process.
  function onError(error: Error) {
    controller.abort(error);
    log.error("the run lock's connection dropped", { error: String(error) });
  }

  // A connection whose lock state is unknown is closed, because a session advisory lock lives as long as it does.
  function giveBack(isLockStateUnknown = false) {
    client.off("error", onError);
    client.release(isLockStateUnknown);
  }

  client.on("error", onError);

  try {
    const { rows } = await client.query<{ locked: boolean | null }>(sql, [key]);

    // pg_advisory_lock returns void, which arrives as null; only try's false means busy.
    if (rows[0]?.locked === false) {
      giveBack();
      return null;
    }
  } catch (error) {
    giveBack(true);
    throw error;
  }

  return {
    client,
    signal: controller.signal,
    async release() {
      let isUnlocked = false;

      try {
        await client.query("SELECT pg_advisory_unlock($1)", [key]);
        isUnlocked = true;
      } finally {
        giveBack(!isUnlocked);
      }
    },
  };
}

// Null while another import or history load holds it, so a scheduled run skips instead of queueing behind a long one.
export function tryRunLock(pool: pg.Pool) {
  return acquire(pool, "SELECT pg_try_advisory_lock($1) AS locked");
}

// Null while another worker run looks up pins.
export function tryPinLock(pool: pg.Pool) {
  return acquire(
    pool,
    "SELECT pg_try_advisory_lock($1) AS locked",
    STORE_PINS_LOCK,
  );
}

// Null while another worker run crawls opening hours.
export function tryHoursLock(pool: pg.Pool) {
  return acquire(
    pool,
    "SELECT pg_try_advisory_lock($1) AS locked",
    STORE_HOURS_LOCK,
  );
}

/** Only looks, since taking the lock for a moment could turn away an import that starts in the same second. */
export async function isRunLockHeld(pool: pg.Pool): Promise<boolean> {
  const { rowCount } = await pool.query(
    `SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND classid = 0 AND objid = $1 AND objsubid = 1 AND granted
       AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
    [PRICES_WRITE_LOCK],
  );

  return rowCount !== 0;
}

// Null while another run still finds alerts.
export function tryAlertLock(pool: pg.Pool) {
  return acquire(
    pool,
    "SELECT pg_try_advisory_lock($1) AS locked",
    PRICE_ALERTS_LOCK,
  );
}

// Null while another run still sends push messages.
export function tryPushLock(pool: pg.Pool) {
  return acquire(pool, "SELECT pg_try_advisory_lock($1) AS locked", PUSH_LOCK);
}

// Null while another run still sends weekly emails.
export function tryWeeklyEmailLock(pool: pg.Pool) {
  return acquire(
    pool,
    "SELECT pg_try_advisory_lock($1) AS locked",
    WEEKLY_EMAIL_LOCK,
  );
}

// Null while another run still backs the history up.
export function tryHistoryBackupLock(pool: pg.Pool) {
  return acquire(
    pool,
    "SELECT pg_try_advisory_lock($1) AS locked",
    HISTORY_BACKUP_LOCK,
  );
}

export function trySearchPreparationLock(pool: pg.Pool) {
  return acquire(
    pool,
    "SELECT pg_try_advisory_lock($1) AS locked",
    SEARCH_PREPARATION_LOCK,
  );
}

// Null while another run still cleans names.
export function tryNamingLock(pool: pg.Pool) {
  return acquire(
    pool,
    "SELECT pg_try_advisory_lock($1) AS locked",
    NAMING_LOCK,
  );
}

export async function waitForRunLock(pool: pg.Pool): Promise<IRunLock> {
  return (await acquire(pool, "SELECT pg_advisory_lock($1) AS locked"))!;
}
