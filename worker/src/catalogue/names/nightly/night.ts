import type pg from "pg";

import { waitForRunLock } from "../../../db/run-lock.js";

import type { IAnswered } from "./ask-names.js";

export async function readNight(pool: pg.Pool, day: string) {
  const result = await pool.query<{
    requests: number;
    passed: number;
    held: number;
    blocked: boolean;
  }>(
    "SELECT requests, passed, held, blocked FROM catalogue.name_night WHERE day = $1",
    [day],
  );

  return result.rows[0] ?? { requests: 0, passed: 0, held: 0, blocked: false };
}

/** Counts a request before it is sent, so a crash cannot spend the day's share twice. */
export async function countRequest(pool: pg.Pool, day: string) {
  await pool.query(
    `INSERT INTO catalogue.name_night (day, requests) VALUES ($1, 1)
     ON CONFLICT (day) DO UPDATE SET requests = name_night.requests + 1`,
    [day],
  );
}

/** A refused key must not be sent again today. */
export async function spendNight(pool: pg.Pool, day: string, requests: number) {
  await pool.query(
    "UPDATE catalogue.name_night SET requests = $2 WHERE day = $1",
    [day, requests],
  );
}

// Every search rebuild runs under this lock, so none reads names halfway through a change, and no save meets a block.
async function underRunLock(
  pool: pg.Pool,
  write: (client: pg.PoolClient) => Promise<unknown>,
) {
  const lock = await waitForRunLock(pool);

  try {
    await write(lock.client);
  } finally {
    await lock.release();
  }
}

/** Also takes back what the same day already saved, so a bad morning shows nothing. */
export async function blockNight(pool: pg.Pool, day: string) {
  // One statement, so a crash cannot leave a blocked day with its names still shown.
  await underRunLock(pool, (client) =>
    client.query(
      `WITH blocked AS (UPDATE catalogue.name_night SET blocked = true, changed_at = now() WHERE day = $1::date)
     DELETE FROM catalogue.published_name WHERE load_id = 'nightly-' || $1::text`,
      [day],
    ),
  );
}

/** The step starts once an environment has had its release load, so it never names a catalogue nobody loaded. */
export async function hasReleaseLoad(pool: pg.Pool) {
  const result = await pool.query<{ loaded: boolean }>(
    "SELECT EXISTS (SELECT FROM catalogue.published_name WHERE load_id NOT LIKE 'nightly-%') AS loaded",
  );

  return result.rows[0]!.loaded;
}

/** Whether a save or a block is not in search yet, so a rebuild that failed is tried again. */
export async function isSearchBehind(pool: pg.Pool) {
  const result = await pool.query<{ behind: boolean }>(
    `SELECT EXISTS (SELECT FROM catalogue.name_night WHERE changed_at >
       coalesce((SELECT max(rebuilt_at) FROM prices.search_state), '-infinity')) AS behind`,
  );

  return result.rows[0]!.behind;
}

/** Held answers are saved too, without a name, so the same text is not asked about again. */
export async function saveNames(
  pool: pg.Pool,
  day: string,
  answered: IAnswered[],
) {
  const rows = answered.map(({ product, model, verdict }) => ({
    product_key: product.key,
    source_hash: product.source_hash,
    original_name: product.original_name,
    original_brand: product.original_brand,
    name: verdict.held === null ? verdict.name : null,
    brand: verdict.held === null ? verdict.brand : null,
    model,
  }));

  // A brand no loaded name carries may be a supplier or a plain word, so the store's brand stays.
  await underRunLock(pool, (client) =>
    client.query(
      `WITH night AS (
       SELECT day FROM catalogue.name_night WHERE day = $1::date AND NOT blocked FOR UPDATE),
     known AS (
       SELECT lower(brand) AS brand FROM catalogue.published_name WHERE brand IS NOT NULL
       UNION
       SELECT lower(c.brand) FROM catalogue.product_name_candidate c
       JOIN catalogue.product_name_batch b USING (batch_id) WHERE b.active AND c.brand IS NOT NULL),
     saved AS (
       INSERT INTO catalogue.published_name
         (load_id, product_key, source_hash, original_name, original_brand, name, brand, model)
       SELECT 'nightly-' || $1, x.product_key, x.source_hash, x.original_name, x.original_brand, x.name,
              (SELECT x.brand FROM known k WHERE k.brand = lower(x.brand)), x.model
       FROM jsonb_to_recordset($2::jsonb) AS x(product_key text, source_hash text,
         original_name text, original_brand text, name text, brand text, model text)
       WHERE EXISTS (SELECT FROM night)
       ON CONFLICT (product_key, load_id) DO UPDATE SET source_hash = excluded.source_hash,
         original_name = excluded.original_name, original_brand = excluded.original_brand,
         name = excluded.name, brand = excluded.brand, model = excluded.model, published_at = clock_timestamp()
       RETURNING name)
     UPDATE catalogue.name_night SET passed = passed + (SELECT count(name) FROM saved),
       held = held + (SELECT count(*) - count(name) FROM saved),
       changed_at = CASE WHEN EXISTS (SELECT FROM saved WHERE name IS NOT NULL) THEN now() ELSE changed_at END
     WHERE day = $1::date`,
      [day, JSON.stringify(rows)],
    ),
  );
}
