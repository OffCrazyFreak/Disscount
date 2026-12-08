import type { DuckDBConnection } from "@duckdb/node-api";

import { log } from "../log.js";

// Owner's rules (price platform plan, step 3): under a tenth of the chain's own anchor price of at least 1 EUR, or
// under a third of the product's median across at least 3 of the chain's stores or at least 3 chains that each sell
// it in at least 3 stores. A sale the chain declares is trusted unless its price is zero (owner, 2026-12-08).
const ANCHOR_MIN_CENTS = 100;
const ANCHOR_RATIO = 10;
const MEDIAN_RATIO = 3;
const MIN_PEERS = 3;

// The lower median of each chain product's shown price over its stores, counted once per distinct price so the
// window sorts a few million rows instead of every store price.
const CHAIN_MEDIANS = `
  counted AS (
    SELECT cp, least(price, coalesce(special, price)) AS shown, count(*) AS n FROM day
    WHERE available IS NOT false AND least(price, coalesce(special, price)) > 0 GROUP BY ALL),
  running AS (
    SELECT cp, shown, sum(n) OVER (PARTITION BY cp ORDER BY shown) AS below, sum(n) OVER (PARTITION BY cp) AS total
    FROM counted),
  chain_median AS (
    SELECT cp, min(shown) FILTER (WHERE below * 2 >= total) AS median, max(total) AS stores FROM running GROUP BY cp),
  product_median AS (
    SELECT p.key, median(m.median) AS median FROM chain_median m
    JOIN codes p ON p.kind = 'product' AND p.id = m.cp WHERE m.stores >= ${MIN_PEERS}
    GROUP BY p.key HAVING count(DISTINCT p.chain_id) >= ${MIN_PEERS})`;

// Marks the day's implausible prices, which the import then keeps out of Postgres, and lists them as rejected.
export async function markSuspectPrices(duck: DuckDBConnection) {
  await duck.run(`CREATE OR REPLACE TEMP TABLE suspect AS
    WITH ${CHAIN_MEDIANS},
    checked AS (
      SELECT d.chain_id, d.cp, d.store, d.price, d.special, d.anchor, d.sale_type, d.available,
             least(d.price, coalesce(d.special, d.price)) AS shown,
             greatest(coalesce(cm.median, 0), coalesce(pm.median, 0)) AS median
      FROM day d
      LEFT JOIN chain_median cm ON cm.cp = d.cp AND cm.stores >= ${MIN_PEERS}
      LEFT JOIN codes p ON p.kind = 'product' AND p.id = d.cp
      LEFT JOIN product_median pm ON pm.key = p.key)
    SELECT *, CASE
                WHEN shown <= 0 THEN 'zero_price'
                WHEN sale_type IS NOT NULL THEN NULL
                WHEN anchor >= ${ANCHOR_MIN_CENTS} AND shown * ${ANCHOR_RATIO} < anchor THEN 'anchor_ratio'
                -- The medians leave out unavailable stores, so an unavailable price is not judged against them.
                WHEN available IS NOT false AND shown * ${MEDIAN_RATIO} < median THEN 'median_ratio'
              END AS reason
    FROM checked WHERE reason IS NOT NULL`);

  await duck.run(
    "UPDATE day SET suspect = true FROM suspect s WHERE day.cp = s.cp AND day.store = s.store",
  );
  await duck.run(`INSERT INTO rejected
    SELECT s.chain_id, st.code, pr.code, s.reason, s.price, s.special, s.anchor, nullif(s.median, 0)
    FROM suspect s
    JOIN codes st ON st.kind = 'store' AND st.id = s.store
    JOIN codes pr ON pr.kind = 'product' AND pr.id = s.cp`);

  const counts = (
    await duck.runAndReadAll(
      "SELECT reason, count(*) FROM suspect GROUP BY reason ORDER BY reason",
    )
  ).getRows();

  log.info(
    "suspect prices",
    Object.fromEntries(
      counts.map(([reason, n]) => [String(reason), Number(n)]),
    ),
  );
}
