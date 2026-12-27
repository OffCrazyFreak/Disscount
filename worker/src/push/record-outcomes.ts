import type pg from "pg";

import type { IDevice, Outcome } from "./deliver.js";

export interface ISent {
  device: IDevice;
  outcome: Outcome;
}

const DELIVERED = `
  UPDATE app.push_subscription SET last_success_at = now() AT TIME ZONE 'UTC', failures = 0, failing_since = NULL
  WHERE id = ANY($1::uuid[])`;

// Each device once a day, or the hourly tries of one long outage would forget them all.
const FAILED = `
  WITH noted AS (
    UPDATE app.push_message m SET failed_devices = m.failed_devices || f.devices
    FROM (SELECT user_id, array_agg(id) AS devices FROM app.push_subscription WHERE id = ANY($1::uuid[]) GROUP BY user_id) f
    WHERE m.user_id = f.user_id AND m.local_date = $2::date)
  UPDATE app.push_subscription d
  SET failures = failures + 1, failing_since = coalesce(failing_since, now() AT TIME ZONE 'UTC')
  WHERE id = ANY($1::uuid[]) AND NOT EXISTS (
    SELECT 1 FROM app.push_message m
    WHERE m.user_id = d.user_id AND m.local_date = $2::date AND d.id = ANY(m.failed_devices))`;

const FORGET = `
  DELETE FROM app.push_subscription
  WHERE id = ANY($1::uuid[]) OR (failures >= 5 AND failing_since < (now() AT TIME ZONE 'UTC') - interval '1 day')`;

const COUNT = `
  UPDATE app.push_message m SET delivered = m.delivered + r.delivered, failed = m.failed + r.failed
  FROM jsonb_to_recordset($1::jsonb) AS r(user_id uuid, delivered int, failed int)
  WHERE m.user_id = r.user_id AND m.local_date = $2::date`;

const RELEASE_DAY = `
  WITH released AS (
    DELETE FROM app.push_message WHERE user_id = ANY($1::uuid[]) AND local_date = $2::date)
  UPDATE app.notification SET pushed_on = NULL WHERE user_id = ANY($1::uuid[]) AND pushed_on = $2::date`;

const HOLD = `
  WITH held AS (
    UPDATE app.push_message SET is_held = true WHERE user_id = ANY($1::uuid[]) AND local_date = $2::date)
  UPDATE app.notification SET pushed_on = NULL WHERE user_id = ANY($1::uuid[]) AND pushed_on = $2::date`;

const DELIVERED_TODAY = `
  SELECT EXISTS (SELECT 1 FROM app.push_message WHERE local_date = $1::date AND delivered > 0) AS "isDelivered"`;

const NOBODY_REACHED = `
  SELECT coalesce(bool_or(is_held), false) AND NOT coalesce(bool_or(delivered > 0), false) AS "isNobodyReached"
  FROM app.push_message WHERE local_date = $1::date`;

const FORGET_OLD_DAYS = `
  DELETE FROM app.push_message WHERE local_date < $1::date - 90`;

export async function recordOutcomes(
  pool: pg.Pool,
  sent: ISent[],
  { today, isKeyWorking }: { today: string; isKeyWorking: boolean },
) {
  function idsOf(wanted: Outcome) {
    return sent
      .filter(({ outcome }) => outcome === wanted)
      .map(({ device }) => device.id);
  }

  await pool.query(DELIVERED, [idsOf("delivered")]);

  // While our key may be wrong nobody is blamed: everyone gets the day back, and with it the note of who failed.
  if (isKeyWorking || idsOf("refused").length === 0) {
    const failed = [...idsOf("unavailable"), ...idsOf("refused")];
    await pool.query(FAILED, [failed, today]);
  }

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

export async function hasDeliveredOn(pool: pg.Pool, day: string) {
  const { rows } = await pool.query<{ isDelivered: boolean }>(DELIVERED_TODAY, [
    day,
  ]);

  return rows[0]!.isDelivered;
}

/** Of the whole day, because the health check would turn green between two tries of one run each. */
export async function isNobodyReached(pool: pg.Pool, day: string) {
  const { rows } = await pool.query<{ isNobodyReached: boolean }>(
    NOBODY_REACHED,
    [day],
  );

  return rows[0]!.isNobodyReached;
}

/** Gives people their day back when nothing reached anyone, so the next run tries again. */
export async function releaseDay(
  pool: pg.Pool,
  userIds: string[],
  today: string,
) {
  await pool.query(RELEASE_DAY, [userIds, today]);
}

/** Lets people try again in an hour when no device of theirs got the message and one may still take it. */
export async function holdForLater(
  pool: pg.Pool,
  sent: ISent[],
  today: string,
) {
  const people = [...Map.groupBy(sent, ({ device }) => device.userId)]
    .filter(
      ([, results]) =>
        results.every(({ outcome }) => outcome !== "delivered") &&
        results.some(
          ({ outcome }) => outcome === "unavailable" || outcome === "busy",
        ),
    )
    .map(([userId]) => userId);

  await pool.query(HOLD, [people, today]);
}

export async function forgetOldDays(pool: pg.Pool, today: string) {
  await pool.query(FORGET_OLD_DAYS, [today]);
}
