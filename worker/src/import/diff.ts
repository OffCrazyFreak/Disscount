import type { DuckDBConnection } from "@duckdb/node-api";

import { advanceChainPrices } from "./chain-prices.js";
import { RECENT_DAYS } from "./peer-medians.js";
import { quote } from "./sql.js";

// A store price missing this long from a chain's file that is otherwise present counts as delisted; one whose code
// moved to another barcode goes the same day.
const DELIST_AFTER_DAYS = 7;

// Compares the day's rows with the last known ones. A chain absent from the archive is not in `day`, so its prices
// stay. A chain whose file has under half of its usual rows or under 80% of its usual stores is partial: nothing of it
// is delisted that day. Usual is the median of its last 7 days, so a run of bad days is caught (owner, 2026-12-08:
// "Usual size"); a chain with no such days is held against its previous file. A suspect price is hidden.
export async function computeChanges(duck: DuckDBConnection, dataDate: string) {
  const date = `DATE ${quote(dataDate)}`;

  await duck.run(`CREATE OR REPLACE TABLE partial_chain AS
    WITH last_day AS (SELECT chain_id, max(last_seen) AS last_seen FROM state GROUP BY chain_id),
    previous AS (
      SELECT s.chain_id, count(*) AS n, count(DISTINCT s.store) AS stores
      FROM state s JOIN last_day l USING (chain_id, last_seen) GROUP BY s.chain_id),
    usual AS (
      SELECT chain_id, median(rows) AS n, median(stores) AS stores FROM chain_size
      WHERE data_date < ${date} AND data_date >= ${date} - ${RECENT_DAYS} GROUP BY chain_id),
    baseline AS (
      SELECT p.chain_id, coalesce(u.n, p.n) AS n, coalesce(u.stores, p.stores) AS stores
      FROM previous p LEFT JOIN usual u USING (chain_id)),
    current AS (SELECT chain_id, count(*) AS n, count(DISTINCT store) AS stores FROM day GROUP BY chain_id)
    SELECT chain_id FROM current JOIN baseline USING (chain_id)
    WHERE current.n * 2 < baseline.n OR current.stores * 10 < baseline.stores * 8`);
  await duck.run(`CREATE OR REPLACE TABLE changes AS
    WITH today AS (SELECT DISTINCT chain_id FROM day),
    known AS (SELECT DISTINCT chain_id FROM state),
    old AS (SELECT * FROM state WHERE chain_id IN (SELECT chain_id FROM today)),
    joined AS (
      SELECT coalesce(d.chain_id, o.chain_id) AS chain_id, coalesce(d.cp, o.cp) AS cp, coalesce(d.store, o.store) AS store,
             d.price, d.special, d.unit, d.best30, d.anchor, d.anchor_date, d.available, d.sale_type,
             CASE WHEN o.suspect THEN o.shown_price ELSE o.price END AS old_price,
             CASE WHEN o.suspect THEN o.shown_special ELSE o.special END AS old_special, o.last_seen,
             CASE
               WHEN o.cp IS NULL THEN CASE WHEN NOT d.suspect THEN 'new' END
               WHEN d.cp IS NULL THEN CASE WHEN o.cp NOT IN (SELECT id FROM codes WHERE kind = 'product')
                                              OR (o.last_seen <= ${date} - ${DELIST_AFTER_DAYS}
                                                  AND o.chain_id NOT IN (SELECT chain_id FROM partial_chain))
                                       THEN CASE WHEN o.suspect THEN 'dropped' ELSE 'removed' END END
               WHEN d.suspect THEN CASE WHEN NOT o.suspect THEN 'hidden' END
               WHEN o.suspect THEN 'shown'
               WHEN d.price IS DISTINCT FROM o.price OR d.special IS DISTINCT FROM o.special THEN 'price'
               WHEN d.available IS DISTINCT FROM o.available THEN 'available'
               WHEN d.unit IS DISTINCT FROM o.unit OR d.best30 IS DISTINCT FROM o.best30 OR d.anchor IS DISTINCT FROM o.anchor
                 OR d.anchor_date IS DISTINCT FROM o.anchor_date OR d.sale_type IS DISTINCT FROM o.sale_type THEN 'detail'
             END AS kind
      FROM day d FULL JOIN old o ON d.cp = o.cp AND d.store = o.store)
    SELECT *, chain_id IN (SELECT chain_id FROM known) AS chain_known FROM joined WHERE kind IS NOT NULL`);

  const rows = (
    await duck.runAndReadAll(
      "SELECT kind, count(*) FROM changes GROUP BY kind ORDER BY kind",
    )
  ).getRows();

  return Object.fromEntries(
    rows.map(([kind, count]) => [String(kind), Number(count)]),
  );
}

// The chains whose file computeChanges judged partial, or that kept no plausible price at all.
export async function partialChains(duck: DuckDBConnection) {
  const rows = (
    await duck.runAndReadAll(`SELECT chain_id FROM partial_chain
      UNION SELECT chain_id FROM day GROUP BY chain_id HAVING bool_and(suspect)`)
  ).getRows();

  return new Set(rows.map(([chainId]) => Number(chainId)));
}

// The disk copy as it will be once the day is applied: seen rows take today's values, delisted ones go, unseen ones
// keep theirs. A hidden price keeps the last price users saw, so the change log compares with that once it is shown again.
export async function prepareNextState(
  duck: DuckDBConnection,
  dataDate: string,
) {
  await duck.run(`CREATE OR REPLACE TABLE state_next AS
    SELECT * FROM state WHERE chain_id NOT IN (SELECT DISTINCT chain_id FROM day)
    UNION ALL BY NAME
    SELECT *, price AS shown_price, special AS shown_special, DATE ${quote(dataDate)} AS last_seen FROM day WHERE NOT suspect
    UNION ALL BY NAME
    SELECT d.*, s.shown_price, s.shown_special, DATE ${quote(dataDate)} AS last_seen
    FROM (SELECT * FROM day WHERE suspect) d LEFT JOIN state s ON s.cp = d.cp AND s.store = d.store
    UNION ALL BY NAME
    SELECT s.* FROM state s
    WHERE s.chain_id IN (SELECT DISTINCT chain_id FROM day)
      AND NOT EXISTS (SELECT 1 FROM day d WHERE d.cp = s.cp AND d.store = s.store)
      AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.kind IN ('removed', 'dropped') AND c.cp = s.cp AND c.store = s.store)`);
}

// After Postgres committed the day, the prepared copy replaces the old one.
export async function advanceState(duck: DuckDBConnection, version: string) {
  await duck.run("BEGIN");

  try {
    await duck.run("DROP TABLE state");
    await duck.run("ALTER TABLE state_next RENAME TO state");
    await advanceChainPrices(duck);
    await duck.run("DELETE FROM meta");
    await duck.run("INSERT INTO meta VALUES ($1)", [version]);
    await duck.run("COMMIT");
  } catch (error) {
    await duck.run("ROLLBACK");
    throw error;
  }

  await duck.run("CHECKPOINT");
}
