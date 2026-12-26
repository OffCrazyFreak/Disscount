import type pg from "pg";

import { croatianHolidaysBetween } from "../croatian-holidays.js";
import { zagrebClock } from "../zagreb-clock.js";
import { encodeStoreHours } from "./encode-store-hours.js";
import {
  hoursWindow,
  mergeStoreHours,
  type IHoursRow,
  type IOverlayRow,
} from "./merge-store-hours.js";

type Timed<T> = Omit<T, "verifiedAt"> & { verifiedAt: Date };

function withIsoTime<T extends { verifiedAt: Date }>(row: T) {
  return { ...row, verifiedAt: row.verifiedAt.toISOString() };
}

async function readCrawled(pool: pg.Pool) {
  const finished = await pool.query<{ finished: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM prices.store_hours_job
                    WHERE job = 'template' AND finished_at IS NOT NULL AND last_error IS NULL) AS finished`,
  );
  // A page the link check found gone (404 or 410) is left out, so the chain's finder stands in.
  const rows = await pool.query<Timed<IHoursRow>>(
    `SELECT chain_code AS chain, store_code AS code, weekly, exceptions, sundays, source, verified_at AS "verifiedAt",
            CASE WHEN link_status = 'broken' THEN NULL ELSE check_url END AS "checkUrl"
     FROM prices.store_hours ORDER BY chain_code, store_code`,
  );
  const overlays = await pool.query<Timed<IOverlayRow>>(
    `SELECT chain_code AS chain, store_code AS code, date::text AS date, ranges, source, verified_at AS "verifiedAt"
     FROM prices.store_hours_overlay ORDER BY chain_code, store_code, date`,
  );

  return {
    finished: finished.rows[0]!.finished,
    rows: rows.rows.map(withIsoTime),
    overlays: overlays.rows.map(withIsoTime),
  };
}

/** The one answer every visitor gets for opening hours, so nobody builds it while a page waits. */
export async function saveCompactHours(
  pool: pg.Pool,
  now: Date,
): Promise<void> {
  const { finished, rows, overlays } = await readCrawled(pool);

  // With nothing to send, an old copy must not go on either; the web app says itself that hours are missing.
  if (rows.length === 0) {
    await pool.query("DELETE FROM prices.store_hours_compact");
    return;
  }

  const today = zagrebClock(now).date;
  const window = hoursWindow(today);
  const body = {
    ...encodeStoreHours(mergeStoreHours(rows, overlays, window), today),
    holidays: croatianHolidaysBetween(window.from, window.to),
    generatedAt: now.toISOString(),
    complete: finished,
  };

  await pool.query(
    `INSERT INTO prices.store_hours_compact (body, complete, built_at) VALUES ($1, $2, $3)
     ON CONFLICT (only_row) DO UPDATE
     SET body = excluded.body, complete = excluded.complete, built_at = excluded.built_at`,
    [JSON.stringify(body), finished, now],
  );
}
