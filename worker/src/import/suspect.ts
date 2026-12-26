import type { DuckDBConnection } from "@duckdb/node-api";

import { log } from "../log.js";

import { buildMedians, PRICE_CAP_CENTS } from "./peer-medians.js";
import { quote } from "./sql.js";

// Owner's rules (price platform plan, step 3): under a tenth of the chain's own anchor price of at least 1 EUR, or
// under a third of the product's median across at least 3 of the chain's stores or at least 3 chains that each sell
// it in at least 3 stores. A sale the chain declares, by a sale type or a special price (the archive fills it only on
// sale rows), is trusted unless it costs 0.01 EUR or less (owner, 2026-12-08: "Trust declared sales", "Hide them").
const ANCHOR_MIN_CENTS = 100;
const ANCHOR_RATIO = 10;
const MEDIAN_RATIO = 3;
const MIN_PEERS = 3;
const PLACEHOLDER_CENTS = 1;

// A chain product whose every store jumps to at least this many times the average of the prices users last saw in its
// stores (kept in the disk copy across hidden days and republished files) is held for a day
// (owner, 2026-12-09: "Narrow rule (Recommended)"): Tommy priced Dove soap at 15.44 EUR in all 79 stores for one day
// between days at 1.85. The same price the next day is believed, since a real new price stays.
const SPIKE_RATIO = 5;

// At least this many times the chain's own median for the product (owner, 2026-12-23: "Build both (Recommended)"): four
// Roto stores list over 500 products at exactly 20 times the price of its other five, such as tagliatelle at 89.75 EUR.
const CHAIN_RATIO = 10;
// Medians up to here are placeholders (Konzum lists a 2.59 EUR frisbee at 0.01 in most stores), so nothing is judged by them.
const PLACEHOLDER_MEDIAN_CENTS = 10;

// Marks the day's implausible prices, which the import then keeps out of Postgres, and lists them as rejected.
export async function markSuspectPrices(
  duck: DuckDBConnection,
  dataDate: string,
) {
  await buildMedians(duck, dataDate, MIN_PEERS);
  await duck.run(`CREATE OR REPLACE TEMP TABLE suspect AS
    WITH shown AS (
      SELECT cp, avg(least(shown_price, coalesce(shown_special, shown_price))) AS base FROM state
      WHERE shown_price IS NOT NULL GROUP BY cp),
    spiked AS (
      SELECT d.cp FROM day d JOIN shown b ON b.cp = d.cp
      GROUP BY d.cp, b.base
      HAVING min(least(d.price, coalesce(d.special, d.price))) >= b.base * ${SPIKE_RATIO}
         AND bool_and(d.sale_type IS NULL AND d.special IS NULL)),
    repeated AS (
      SELECT DISTINCT s.cp, s.store FROM state s JOIN day d ON d.cp = s.cp AND d.store = s.store
      WHERE s.suspect AND s.price = d.price AND s.last_seen < DATE ${quote(dataDate)} AND s.cp IN (SELECT cp FROM spiked)),
    -- The regular price coming back after a deep sale is no spike, though the last average held the sale price: a store
    -- that declared a sale last time now charges no more than its regular price then.
    on_sale AS (
      SELECT DISTINCT s.cp, s.store FROM state s JOIN day d ON d.cp = s.cp AND d.store = s.store
      WHERE (s.special IS NOT NULL OR s.sale_type IS NOT NULL) AND s.cp IN (SELECT cp FROM spiked)
        AND least(d.price, coalesce(d.special, d.price)) <= s.price),
    -- Where most stores clear a product out on a declared sale, the median is the sale and a normal price sits far above.
    -- Today's medians only: one carried over from a weak file's last full day can be a sale that has ended.
    above_chain AS (
      SELECT d.cp, cm.median FROM day d JOIN today_median cm ON cm.cp = d.cp AND cm.stores >= ${MIN_PEERS} AND cm.median > ${PLACEHOLDER_MEDIAN_CENTS}
      WHERE d.available IS NOT false AND least(d.price, coalesce(d.special, d.price)) > 0
      GROUP BY d.cp, cm.median
      HAVING max(least(d.price, coalesce(d.special, d.price))) >= cm.median::BIGINT * ${CHAIN_RATIO}
         AND count(*) FILTER (WHERE d.sale_type IS NOT NULL OR d.special IS NOT NULL) * 2 < count(*)),
    checked AS (
      SELECT d.chain_id, d.cp, d.store, d.price, d.special, d.anchor, d.available,
             d.sale_type IS NOT NULL OR d.special IS NOT NULL AS declared,
             -- BIGINT, since Kaufland's 20,745,288.00 EUR on 2026-01-03 times either ratio overflows an integer.
             least(d.price, coalesce(d.special, d.price))::BIGINT AS shown,
             a.median AS chain_median,
             greatest(coalesce(cm.median, 0), coalesce(pm.median, 0)) AS median,
             a.cp IS NOT NULL AND d.available IS NOT false
               AND least(d.price, coalesce(d.special, d.price)) >= a.median::BIGINT * ${CHAIN_RATIO} AS above,
             d.cp IN (SELECT cp FROM spiked) AND r.cp IS NULL AND o.cp IS NULL AS spike
      FROM day d
      LEFT JOIN repeated r ON r.cp = d.cp AND r.store = d.store
      LEFT JOIN above_chain a ON a.cp = d.cp
      LEFT JOIN on_sale o ON o.cp = d.cp AND o.store = d.store
      LEFT JOIN chain_median cm ON cm.cp = d.cp AND cm.stores >= ${MIN_PEERS}
      LEFT JOIN codes p ON p.kind = 'product' AND p.id = d.cp
      LEFT JOIN product_median pm ON pm.key = p.key)
    SELECT *, CASE
                WHEN shown <= 0 THEN 'zero_price'
                WHEN greatest(price, coalesce(special, 0)) >= ${PRICE_CAP_CENTS} THEN 'over_cap'
                WHEN declared AND shown <= ${PLACEHOLDER_CENTS} THEN 'cent_sale'
                WHEN declared THEN NULL
                WHEN anchor >= ${ANCHOR_MIN_CENTS} AND shown * ${ANCHOR_RATIO} < anchor THEN 'anchor_ratio'
                -- The medians leave out unavailable stores, so an unavailable price is not judged against them.
                WHEN available IS NOT false AND shown * ${MEDIAN_RATIO} < median THEN 'median_ratio'
                WHEN above THEN 'chain_ratio'
                -- Judged per store: a store repeating yesterday's price or ending its sale is believed, the others not.
                WHEN spike THEN 'price_spike'
              END AS reason
    FROM checked WHERE reason IS NOT NULL`);

  await duck.run(
    "UPDATE day SET suspect = true FROM suspect s WHERE day.cp = s.cp AND day.store = s.store",
  );
  await duck.run(`INSERT INTO rejected
    SELECT s.chain_id, st.code, pr.code, s.reason, s.price, s.special, s.anchor,
           CASE WHEN s.reason = 'chain_ratio' THEN s.chain_median ELSE nullif(s.median, 0) END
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
