import type pg from "pg";

import { isSameProduct, type ISwitch } from "./barcode-switch.js";
import { LinkGroups } from "./link-groups.js";
import { apartPairs, VERDICTS, type Verdict } from "./links.js";

// Codes whose old price ends the day the next barcode's starts, at the same price, where nothing else sold the old one.
// The next barcode need not be today's: an import that catches up on several days can bring two switches at once.
// Roto stays out: its old rows can carry another product's name (issue #873).
// Materialized steps, because Postgres misjudges how few rows are left and one query ran past two minutes on dev.
const HANDOVERS = `
  WITH ended AS MATERIALIZED (
    SELECT o.*, closed.data_date AS closed_on, last.avg_cents AS last_cents
    FROM prices.chain_product o
    JOIN LATERAL (SELECT h.data_date, h.avg_cents FROM prices.chain_price_history h
                  WHERE h.chain_product_id = o.id ORDER BY h.data_date DESC LIMIT 1) closed ON closed.avg_cents IS NULL
    JOIN LATERAL (SELECT h.avg_cents FROM prices.chain_price_history h
                  WHERE h.chain_product_id = o.id AND h.avg_cents IS NOT NULL
                  ORDER BY h.data_date DESC LIMIT 1) last ON true
    WHERE o.replaced_on IS NOT NULL AND o.name IS NOT NULL
  ), handed_over AS MATERIALIZED (
    SELECT o.chain_id, o.code, o.id, o.product_id, o.closed_on, o.name, o.unit, o.quantity, o.unit_price_size,
           n.product_id AS new_product_id, n.name AS new_name, n.unit AS new_unit, n.quantity AS new_quantity,
           n.unit_price_size AS new_unit_price_size
    FROM ended o
    JOIN LATERAL (SELECT * FROM prices.chain_product x WHERE x.chain_id = o.chain_id AND x.code = o.code
                  AND x.id <> o.id AND x.name IS NOT NULL OFFSET 0) n ON true
    JOIN prices.chain_price_history opened ON opened.chain_product_id = n.id AND opened.data_date = o.closed_on
         AND abs(opened.avg_cents - o.last_cents) <= o.last_cents * 0.005
  )
  SELECT ch.code AS chain, s.code, po.key AS member, pn.key AS product, s.closed_on::text AS "switchedOn",
         s.name, s.unit, s.quantity, s.unit_price_size::float8 AS "unitPriceSize", s.new_name AS "newName",
         s.new_unit AS "newUnit", s.new_quantity AS "newQuantity",
         s.new_unit_price_size::float8 AS "newUnitPriceSize",
         (SELECT coalesce(json_agg(json_build_object('amount', x.size_amount::float8, 'unit', x.size_unit)), '[]')
          FROM prices.chain_product x WHERE x.product_id = s.new_product_id AND x.chain_id <> s.chain_id
            AND x.replaced_on IS NULL AND x.size_amount > 0) AS "otherSizes"
  FROM handed_over s
  JOIN prices.chain ch ON ch.id = s.chain_id AND ch.code <> 'roto'
  JOIN prices.product po ON po.id = s.product_id
  JOIN prices.product pn ON pn.id = s.new_product_id
  WHERE NOT EXISTS (SELECT 1 FROM prices.chain_product x WHERE x.product_id = s.product_id AND x.id <> s.id)
    AND NOT EXISTS (SELECT 1 FROM prices.chain_product x WHERE x.product_id = s.new_product_id
                    AND x.chain_id = s.chain_id AND x.replaced_on IS NULL AND lower(x.name) <> lower(s.new_name))
    AND (SELECT count(*) FROM prices.chain_product x WHERE x.chain_id = s.chain_id AND x.code = s.code) <= 3
  ORDER BY s.closed_on, ch.code, s.code, s.id, s.new_product_id`;

/**
 * Joins a product's old and new barcode when a chain code moved between them and everything else stayed the same
 * (owner, 2026-12-23: "Build the rule"). An `apart` verdict in product-links.json always wins.
 */
export async function linkSwitches(
  client: pg.PoolClient,
  verdicts: Verdict[] = VERDICTS,
): Promise<number> {
  let linked = 0;

  await client.query("BEGIN");

  try {
    const { rows } = await client.query<ISwitch>(HANDOVERS);
    const groups = await LinkGroups.load(client, apartPairs(verdicts));

    for (const found of rows.filter(isSameProduct)) {
      if (groups.mainOf(found.member) === groups.mainOf(found.product)) {
        continue;
      }

      const joined = await groups.join(
        groups.groupOf(found.member),
        found.product,
        {
          method: "rule",
          score: null,
          fromDay: found.switchedOn,
          note: `${found.chain} code ${found.code} changed barcode, same name and price`,
        },
      );

      linked += joined ?? 0;
    }

    if (linked > 0) {
      await client.query(
        "UPDATE prices.search_state SET rebuilt_at = '-infinity'",
      );
    }

    await client.query("COMMIT");

    return linked;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
