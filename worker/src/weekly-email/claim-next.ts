import type pg from "pg";

import {
  hasUncheckedWatch,
  isStillTrue,
  isStillWanted,
} from "../alerts/still-true.js";

export interface IOffer {
  productKey: string;
  name: string;
  sizeAmount: number | null;
  sizeUnit: string | null;
  usualCents: number;
  priceDate: string;
  shops: { chain: string; avgCents: number; lowestCents: number }[];
}

export interface ICard {
  cardName: string;
  expiresOn: string;
}

/** What the web app gets; it knows the address and the language, and the worker never does. */
export interface IWeeklyEmail {
  userId: string;
  /** The Monday that names the week. */
  weekStart: string;
  offers: IOffer[];
  cards: ICard[];
}

function isMailable(
  day: string,
  since: string,
  until: string,
  holds = isStillTrue,
) {
  return `n.ended_at IS NULL AND n.seen_at IS NULL AND n.news_at >= ${since} AND n.news_at < ${until} AND ${holds(day)}`;
}

// The last date that was the person's weekday, today included, so a day over the daily cap is made up for within six;
// a day without news by its last run is not, or an email would come on any day. Two never come within four days, as a
// late one or a new day would allow. It waits for the day's prices until noon (docs/EMAIL.md).
const NEXT_DUE = `
  WITH clock AS (
    SELECT $1::timestamptz AT TIME ZONE 'Europe/Zagreb' AS local, $1::timestamptz AT TIME ZONE 'UTC' AS utc),
  prices AS (
    SELECT extract(hour FROM c.local) >= 12
      OR EXISTS (SELECT 1 FROM app.alert_run r WHERE r.data_date = c.local::date) AS are_ready
    FROM clock c),
  people AS (
    SELECT s.user_id, s.email_since, c.utc, c.local::date AS today,
           c.local::date - (extract(isodow FROM c.local)::int - s.email_day + 7) % 7 AS due_on
    FROM clock c
    JOIN prices ON prices.are_ready
    JOIN app.alert_settings s ON s.email_on AND extract(hour FROM c.local) BETWEEN 9 AND 20
    JOIN app.app_user u ON u.id = s.user_id AND u.deleted_at IS NULL)
  SELECT p.user_id AS "userId", p.today::text, date_trunc('week', p.due_on)::date::text AS "weekStart", w.since::text,
         w.until_at::text AS "until"
  FROM people p
  CROSS JOIN LATERAL (
    -- The shared >= includes the saved cutoff. One timestamp tick keeps the two older strict bounds exclusive.
    SELECT greatest(max(coalesce(m.news_until, m.claimed_at + interval '1 microsecond')),
                    p.utc - interval '7 days' + interval '1 microsecond') AS since,
           least(p.utc, (p.due_on + time '21:00') AT TIME ZONE 'Europe/Zagreb' AT TIME ZONE 'UTC') AS until_at,
           max(m.claimed_at) AS last
    FROM app.email_message m WHERE m.user_id = p.user_id) w
  WHERE p.due_on >= p.email_since
    AND (w.last IS NULL OR p.today - (w.last AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Zagreb')::date >= 4)
    AND p.user_id <> ALL($2::uuid[])
    AND NOT EXISTS (
      SELECT 1 FROM app.email_message m
      WHERE m.user_id = p.user_id AND m.week_start = date_trunc('week', p.due_on)::date)
    AND EXISTS (
      SELECT 1 FROM app.notification n WHERE n.user_id = p.user_id AND ${isMailable("p.today", "w.since", "w.until_at", isStillWanted)})
  ORDER BY p.due_on, w.last NULLS FIRST, p.user_id
  -- Several, so people whose email waits do not each cost another search.
  LIMIT 50`;

// Sending then would move the news cutoff past a held offer, so the whole email waits.
const IS_HELD = `SELECT ${hasUncheckedWatch("$1")} AS "isHeld"`;

const CLAIM = `
  INSERT INTO app.email_message (user_id, week_start, claimed_at, news_until)
  VALUES ($1, $2, $3::timestamptz AT TIME ZONE 'UTC', $4::timestamp)`;

const NEWS = `
  SELECT n.kind, n.data || jsonb_build_object('productKey', n.subject) AS data
  FROM app.notification n
  WHERE n.user_id = $1 AND ${isMailable("$2::date", "$3::timestamp", "$4::timestamp")}
  ORDER BY n.news_at DESC, n.id`;

interface IDueRow {
  userId: string;
  weekStart: string;
  today: string;
  since: string;
  until: string;
}

interface INewsRow {
  kind: "PRICE_DROP" | "CARD_EXPIRY";
  data: never;
}

/** What this person can be told now; nothing while one of their watches waits to be checked. */
async function newsNow(
  client: pg.PoolClient,
  { userId, today, since, until }: IDueRow,
) {
  const held = await client.query<{ isHeld: boolean }>(IS_HELD, [userId]);
  if (held.rows[0]!.isHeld) return [];

  const { rows } = await client.query<INewsRow>(NEWS, [
    userId,
    today,
    since,
    until,
  ]);

  return rows;
}

/** The next due person who has something to be told now. */
async function nextPerson(
  client: pg.PoolClient,
  now: Date,
  passedOver: string[],
) {
  for (;;) {
    const { rows } = await client.query<IDueRow>(NEXT_DUE, [now, passedOver]);

    if (rows.length === 0) return null;

    for (const person of rows) {
      const news = await newsNow(client, person);
      if (news.length > 0) return { ...person, news };

      // Into the run's own list, so later claims do not ask about this person again.
      passedOver.push(person.userId);
    }
  }
}

/** Marks the next person's week as sent before anything goes out, so a crash loses an email and never doubles one. */
export async function claimNext(
  pool: pg.Pool,
  { now, passedOver }: { now: Date; passedOver: string[] },
): Promise<IWeeklyEmail | null> {
  const client = await pool.connect();

  try {
    // One view of the data throughout, so whoever is due also has news.
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    const person = await nextPerson(client, now, passedOver);

    if (!person) {
      await client.query("COMMIT");
      return null;
    }

    const { userId, weekStart, until, news } = person;
    await client.query(CLAIM, [userId, weekStart, now, until]);
    await client.query("COMMIT");

    return {
      userId,
      weekStart,
      offers: news
        .filter(({ kind }) => kind === "PRICE_DROP")
        .map(({ data }) => data),
      cards: news
        .filter(({ kind }) => kind === "CARD_EXPIRY")
        .map(({ data }) => data),
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Gives a person their week back when nothing was sent, so a later run tries again. */
export async function releaseWeek(
  pool: pg.Pool,
  { userId, weekStart }: IWeeklyEmail,
) {
  await pool.query(
    "DELETE FROM app.email_message WHERE user_id = $1 AND week_start = $2",
    [userId, weekStart],
  );
}

export async function forgetOldWeeks(pool: pg.Pool, today: string) {
  await pool.query(
    "DELETE FROM app.email_message WHERE week_start < $1::date - 90",
    [today],
  );
}
