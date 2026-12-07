import type pg from "pg";

import { log } from "../log.js";

// Any constant shared by every writer of the prices schema; Postgres advisory locks are keyed by a number.
const PRICES_WRITE_LOCK = 7742;

export interface IRunLock {
  release(): Promise<void>;
}

async function acquire(pool: pg.Pool, sql: string): Promise<IRunLock | null> {
  const client = await pool.connect();

  // A checked-out client has no pool error listener, so a dropped connection would crash the process.
  function onError(error: Error) {
    log.error("the run lock's connection dropped", { error: String(error) });
  }

  function giveBack() {
    client.off("error", onError);
    client.release();
  }

  client.on("error", onError);

  try {
    const { rows } = await client.query<{ locked: boolean | null }>(sql, [
      PRICES_WRITE_LOCK,
    ]);

    // pg_advisory_lock returns void, which arrives as null; only try's false means busy.
    if (rows[0]?.locked === false) {
      giveBack();
      return null;
    }
  } catch (error) {
    giveBack();
    throw error;
  }

  return {
    async release() {
      try {
        await client.query("SELECT pg_advisory_unlock($1)", [
          PRICES_WRITE_LOCK,
        ]);
      } finally {
        giveBack();
      }
    },
  };
}

// Null while another import or replay holds it, so a scheduled run skips instead of queueing behind a long one.
export function tryRunLock(pool: pg.Pool) {
  return acquire(pool, "SELECT pg_try_advisory_lock($1) AS locked");
}

export async function waitForRunLock(pool: pg.Pool): Promise<IRunLock> {
  return (await acquire(pool, "SELECT pg_advisory_lock($1) AS locked"))!;
}
