import type pg from "pg";

import type { IDevice, Outcome } from "./deliver.js";

export interface ISent {
  device: IDevice;
  outcome: Outcome;
}

const DELIVERED = `
  UPDATE app.push_subscription SET last_success_at = now() AT TIME ZONE 'UTC', failures = 0, failing_since = NULL
  WHERE id = ANY($1::uuid[])`;

const FAILED = `
  UPDATE app.push_subscription
  SET failures = failures + 1, failing_since = coalesce(failing_since, now() AT TIME ZONE 'UTC')
  WHERE id = ANY($1::uuid[])`;

const FORGET = `
  DELETE FROM app.push_subscription
  WHERE id = ANY($1::uuid[]) OR (failures >= 5 AND failing_since < (now() AT TIME ZONE 'UTC') - interval '1 day')`;

const COUNT = `
  UPDATE app.push_message m SET delivered = m.delivered + r.delivered, failed = m.failed + r.failed
  FROM jsonb_to_recordset($1::jsonb) AS r(user_id uuid, delivered int, failed int)
  WHERE m.user_id = r.user_id AND m.local_date = $2::date`;

const FORGET_OLD_DAYS = `
  DELETE FROM app.push_message WHERE local_date < $1::date - 90`;

export async function recordOutcomes(
  pool: pg.Pool,
  sent: ISent[],
  today: string,
) {
  function idsOf(wanted: Outcome) {
    return sent
      .filter(({ outcome }) => outcome === wanted)
      .map(({ device }) => device.id);
  }

  await pool.query(DELIVERED, [idsOf("delivered")]);
  await pool.query(FAILED, [idsOf("unavailable")]);
  await pool.query(FORGET, [idsOf("gone")]);

  const byPerson = Map.groupBy(sent, ({ device }) => device.userId);
  const counts = [...byPerson].map(([userId, results]) => {
    const delivered = results.filter(
      ({ outcome }) => outcome === "delivered",
    ).length;

    return { user_id: userId, delivered, failed: results.length - delivered };
  });

  await pool.query(COUNT, [JSON.stringify(counts), today]);
}

export async function forgetOldDays(pool: pg.Pool, today: string) {
  await pool.query(FORGET_OLD_DAYS, [today]);
}
