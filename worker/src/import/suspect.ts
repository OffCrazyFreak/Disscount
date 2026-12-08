import type { DuckDBConnection } from "@duckdb/node-api";

import { log } from "../log.js";

import { buildMedians } from "./peer-medians.js";

// Owner's rules (price platform plan, step 3): under a tenth of the chain's own anchor price of at least 1 EUR, or
// under a third of the product's median across at least 3 of the chain's stores or at least 3 chains that each sell
// it in at least 3 stores. A sale the chain declares, by a sale type or a special price (the archive fills it only on
// sale rows), is trusted unless it costs 0.01 EUR or less (owner, 2026-12-08: "Trust declared sales", "Hide them").
const ANCHOR_MIN_CENTS = 100;
const ANCHOR_RATIO = 10;
const MEDIAN_RATIO = 3;
const MIN_PEERS = 3;
const PLACEHOLDER_CENTS = 1;

// Marks the day's implausible prices, which the import then keeps out of Postgres, and lists them as rejected.
export async function markSuspectPrices(
  duck: DuckDBConnection,
  dataDate: string,
) {
  await buildMedians(duck, dataDate, MIN_PEERS);
  await duck.run(`CREATE OR REPLACE TEMP TABLE suspect AS
    WITH checked AS (
      SELECT d.chain_id, d.cp, d.store, d.price, d.special, d.anchor, d.available,
             d.sale_type IS NOT NULL OR d.special IS NOT NULL AS declared,
             least(d.price, coalesce(d.special, d.price)) AS shown,
             greatest(coalesce(cm.median, 0), coalesce(pm.median, 0)) AS median
      FROM day d
      LEFT JOIN chain_median cm ON cm.cp = d.cp AND cm.stores >= ${MIN_PEERS}
      LEFT JOIN codes p ON p.kind = 'product' AND p.id = d.cp
      LEFT JOIN product_median pm ON pm.key = p.key)
    SELECT *, CASE
                WHEN shown <= 0 THEN 'zero_price'
                WHEN declared AND shown <= ${PLACEHOLDER_CENTS} THEN 'cent_sale'
                WHEN declared THEN NULL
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
