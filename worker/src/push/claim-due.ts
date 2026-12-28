import type pg from "pg";

import { isStillTrue, isStillWanted } from "../alerts/still-true.js";
import type { INews } from "./compose-message.js";

export interface IDue {
  userId: string;
  news: INews;
}

/** What may still go out as news on a day. News of the day before counts, for an evening price drop after the hour. */
function isSendable(day: string, holds = isStillTrue) {
  return `n.ended_at IS NULL AND n.news_at IS NOT NULL AND n.seen_at IS NULL AND n.pushed_on IS NULL
    AND n.news_at AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Zagreb' >= ${day} - 1
    AND ${holds(day)}`;
}

/** About hourly, so a long outage is not asked on every run; five minutes less, as runs start a little unevenly. */
function mayTryAgain(now: string) {
  return `m.is_held AND m.claimed_at <= ${now}::timestamptz AT TIME ZONE 'UTC' - interval '55 minutes'`;
}

// A person's hour has come and something is new to them that they have not seen (docs/PUSH.md). The noon push waits for
// the prices of about 11:00, until 14:00. In random order, so people whose devices refuse never hold up the same others.
const DUE = `
  WITH clock AS (
    SELECT $1::timestamptz AT TIME ZONE 'Europe/Zagreb' AS local),
  prices AS (
    SELECT EXISTS (
      SELECT 1 FROM app.alert_run r, clock
      WHERE r.data_date = clock.local::date
        AND r.version_updated AT TIME ZONE 'Europe/Zagreb' >= clock.local::date + interval '11 hours') AS are_noon_in)
  SELECT n.user_id
  FROM clock, prices, app.notification n
  LEFT JOIN app.alert_settings s ON s.user_id = n.user_id
  WHERE ${isSendable("clock.local::date", isStillWanted)}
    AND extract(hour FROM clock.local) BETWEEN coalesce(s.push_hour, 12) AND 21
    AND (coalesce(s.push_hour, 12) <> 12 OR prices.are_noon_in OR extract(hour FROM clock.local) >= 14)
    AND n.user_id <> ALL($3::uuid[])
    AND EXISTS (SELECT 1 FROM app.push_subscription d WHERE d.user_id = n.user_id)
    AND NOT EXISTS (
      SELECT 1 FROM app.push_message m WHERE m.user_id = n.user_id AND m.local_date = clock.local::date
        AND NOT (${mayTryAgain("$1")}))
  GROUP BY n.user_id
  ORDER BY random()
  LIMIT $2`;

const CLAIM_DAY = `
  INSERT INTO app.push_message AS m (user_id, local_date, claimed_at)
  SELECT id, $2::date, $3::timestamptz AT TIME ZONE 'UTC' FROM unnest($1::uuid[]) AS id
  ON CONFLICT (local_date, user_id) DO UPDATE SET claimed_at = excluded.claimed_at, is_held = false
    WHERE ${mayTryAgain("$3")}
  RETURNING user_id, m.xmax <> 0 AS "wasHeld"`;

const CLAIM_NEWS = `
  UPDATE app.notification n SET pushed_on = $2::date
  WHERE n.user_id = ANY($1::uuid[]) AND ${isSendable("$2::date")}
  RETURNING n.user_id AS "userId", n.kind, n.data`;

// The bell was opened, or the account deleted, between the first look and the claim.
// A day already tried stays held, or its failed devices would be forgotten.
const HOLD_EMPTY_RETRIES = `
  UPDATE app.push_message SET is_held = true
  WHERE user_id = ANY($1::uuid[]) AND user_id <> ALL($2::uuid[]) AND local_date = $3::date`;

const GIVE_BACK_EMPTY_DAYS = `
  DELETE FROM app.push_message
  WHERE user_id = ANY($1::uuid[]) AND user_id <> ALL($2::uuid[]) AND local_date = $3::date`;

interface INewsRow {
  userId: string;
  kind: "PRICE_DROP" | "CARD_EXPIRY";
  data: never;
}

/** Marks a day for those of the next people who still have something to be told. */
async function claimBatch(
  client: pg.PoolClient,
  {
    now,
    today,
    limit,
    passedOver,
  }: { now: Date; today: string; limit: number; passedOver: string[] },
) {
  const due = await client.query<{ user_id: string }>(DUE, [
    now,
    limit,
    passedOver,
  ]);
  const dueIds = due.rows.map((row) => row.user_id);
  const claimed = await client.query<{ user_id: string; wasHeld: boolean }>(
    CLAIM_DAY,
    [dueIds, today, now],
  );
  const claimedIds = claimed.rows.map((row) => row.user_id);
  const idsWhere = (wasHeld: boolean) =>
    claimed.rows
      .filter((row) => row.wasHeld === wasHeld)
      .map((row) => row.user_id);
  const { rows } = await client.query<INewsRow>(CLAIM_NEWS, [
    claimedIds,
    today,
  ]);
  const toldIds = rows.map((row) => row.userId);
  await client.query(HOLD_EMPTY_RETRIES, [idsWhere(true), toldIds, today]);
  await client.query(GIVE_BACK_EMPTY_DAYS, [idsWhere(false), toldIds, today]);

  return { dueIds, rows };
}

/** Marks the next people's day as sent before anything goes out, so a crash loses a message and never doubles one. */
export async function claimDue(
  pool: pg.Pool,
  { now, today, limit }: { now: Date; today: string; limit: number },
): Promise<IDue[]> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const passedOver: string[] = [];
    let rows: INewsRow[] = [];

    // A batch in which everyone's offers are waiting must not end the run for those behind it.
    for (;;) {
      const batch = await claimBatch(client, {
        now,
        today,
        limit,
        passedOver,
      });
      rows = batch.rows;
      if (rows.length > 0 || batch.dueIds.length === 0) break;
      passedOver.push(...batch.dueIds);
    }

    await client.query("COMMIT");

    return [...Map.groupBy(rows, (row) => row.userId)].map(
      ([userId, news]) => ({
        userId,
        news: {
          offers: news
            .filter(({ kind }) => kind === "PRICE_DROP")
            .map(({ data }) => data),
          cards: news
            .filter(({ kind }) => kind === "CARD_EXPIRY")
            .map(({ data }) => data),
        },
      }),
    );
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
