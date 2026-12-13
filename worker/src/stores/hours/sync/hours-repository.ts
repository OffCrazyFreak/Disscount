import type pg from "pg";

import type {
  HoursSource,
  IDatedRanges,
  IParsedHours,
} from "../hours-source-types.js";
import type { LinkStatus } from "./link-status.js";
import type { IGateState, RunStatus } from "./run-gate.js";

export type HoursJob = "template" | "overlay";

export type HoursRepository = ReturnType<typeof createHoursRepository>;

export function createHoursRepository(pool: pg.Pool) {
  // A new page has not been checked yet, and a chain's own hours always replace OpenStreetMap's, never the reverse.
  async function saveStoreHours(
    store: { chain: string; code: string },
    hours: IParsedHours,
    source: HoursSource,
    checkUrl: string | null,
    verifiedAt: Date,
  ): Promise<void> {
    await pool.query(
      `INSERT INTO prices.store_hours AS h
         (chain_code, store_code, weekly, exceptions, sundays, source, check_url, verified_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (chain_code, store_code) DO UPDATE
       SET weekly = excluded.weekly, exceptions = excluded.exceptions, sundays = excluded.sundays,
           source = excluded.source, check_url = excluded.check_url, verified_at = excluded.verified_at,
           link_status = CASE WHEN h.check_url IS DISTINCT FROM excluded.check_url THEN NULL ELSE h.link_status END,
           link_failures = CASE WHEN h.check_url IS DISTINCT FROM excluded.check_url THEN 0 ELSE h.link_failures END,
           link_checked_at = CASE WHEN h.check_url IS DISTINCT FROM excluded.check_url THEN NULL ELSE h.link_checked_at END
       WHERE excluded.source = 'chain' OR h.source = 'osm'`,
      [
        store.chain,
        store.code,
        JSON.stringify(hours.weekly),
        JSON.stringify(hours.dated),
        hours.sundays ?? "dated",
        source,
        checkUrl,
        verifiedAt,
      ],
    );
  }

  /**
   * A date the chain announced for some of its stores this poll but no longer for this one was withdrawn, so it goes,
   * from the template's exceptions too. A poll that announced nothing (a page that failed) withdraws nothing.
   */
  async function saveOverlay(
    store: { chain: string; code: string },
    days: IDatedRanges[],
    announced: string[],
    verifiedAt: Date,
  ): Promise<void> {
    const kept = days.map((day) => day.date);
    const withdrawn = announced.filter((date) => !kept.includes(date));
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      for (const day of days) {
        await client.query(
          `INSERT INTO prices.store_hours_overlay (chain_code, store_code, date, ranges, source, verified_at)
           VALUES ($1, $2, $3, $4, 'chain', $5)
           ON CONFLICT (chain_code, store_code, date) DO UPDATE
           SET ranges = excluded.ranges, source = excluded.source, verified_at = excluded.verified_at`,
          [
            store.chain,
            store.code,
            day.date,
            JSON.stringify(day.ranges),
            verifiedAt,
          ],
        );
      }

      if (withdrawn.length > 0) {
        await client.query(
          `DELETE FROM prices.store_hours_overlay
           WHERE chain_code = $1 AND store_code = $2 AND date = ANY ($3::date[])`,
          [store.chain, store.code, withdrawn],
        );
        await client.query(
          `UPDATE prices.store_hours
           SET exceptions = coalesce((SELECT jsonb_agg(day) FROM jsonb_array_elements(exceptions) AS day
                                      WHERE NOT (day->>'date' = ANY ($3::text[]))), '[]')
           WHERE chain_code = $1 AND store_code = $2`,
          [store.chain, store.code, withdrawn],
        );
      }

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  /** Announcements for days already past only weigh down every read. */
  async function deleteOverlaysBefore(date: string): Promise<void> {
    await pool.query("DELETE FROM prices.store_hours_overlay WHERE date < $1", [
      date,
    ]);
  }

  async function readGate(job: HoursJob, chain: string): Promise<IGateState> {
    const result = await pool.query<IGateState>(
      `SELECT accepted_count AS "acceptedCount", rejected_in_a_row AS "rejectedInARow"
       FROM prices.store_hours_run WHERE job = $1 AND chain_code = $2`,
      [job, chain],
    );

    return result.rows[0] ?? { acceptedCount: null, rejectedInARow: 0 };
  }

  async function recordRun(
    job: HoursJob,
    chain: string,
    status: RunStatus,
    count: number | null,
    error: string | null = null,
  ): Promise<void> {
    await pool.query(
      `INSERT INTO prices.store_hours_run AS r
         (job, chain_code, accepted_count, accepted_at, last_count, last_status, last_error, last_run_at,
          rejected_in_a_row)
       VALUES ($1, $2, CASE WHEN $3 = 'accepted' THEN $4::integer END, CASE WHEN $3 = 'accepted' THEN now() END,
               $4, $3, $5, now(), CASE WHEN $3 = 'rejected' AND $4::integer > 0 THEN 1 ELSE 0 END)
       ON CONFLICT (job, chain_code) DO UPDATE
       SET last_count = excluded.last_count, last_status = excluded.last_status,
           last_error = excluded.last_error, last_run_at = excluded.last_run_at,
           accepted_count = CASE WHEN $3 = 'accepted' THEN excluded.accepted_count ELSE r.accepted_count END,
           accepted_at = CASE WHEN $3 = 'accepted' THEN excluded.accepted_at ELSE r.accepted_at END,
           rejected_in_a_row = CASE WHEN $3 = 'rejected' AND $4::integer > 0 THEN r.rejected_in_a_row + 1 ELSE 0 END`,
      [job, chain, status, count, error],
    );
  }

  /** Least recently checked first, so a run cut short never starves the same links. */
  async function readCheckUrls(): Promise<string[]> {
    const result = await pool.query<{ url: string }>(
      `SELECT check_url AS url FROM prices.store_hours
       WHERE check_url IS NOT NULL
       GROUP BY check_url
       ORDER BY min(link_checked_at) ASC NULLS FIRST, check_url`,
    );

    return result.rows.map((row) => row.url);
  }

  /** An unverified check proves nothing, so a link already found gone stays broken until it answers again. */
  async function saveLinkStatus(url: string, status: LinkStatus) {
    await pool.query(
      `UPDATE prices.store_hours
       SET link_status = CASE WHEN $2 = 'unverified' AND link_status = 'broken' THEN 'broken' ELSE $2 END,
           link_checked_at = now(),
           link_failures = CASE WHEN $2 = 'ok' THEN 0 ELSE link_failures + 1 END
       WHERE check_url = $1`,
      [url, status],
    );
  }

  return {
    saveStoreHours,
    saveOverlay,
    deleteOverlaysBefore,
    readGate,
    recordRun,
    readCheckUrls,
    saveLinkStatus,
  };
}
