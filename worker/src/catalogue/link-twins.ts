import type pg from "pg";

import { groupsAreBehind } from "../import/price-groups/group-state.js";
import { namesOneProduct } from "./barcode-switch.js";
import { VERDICTS, type Verdict } from "./links.js";
import { writeRuleLinks } from "./rule-links.js";
import { describeOneProduct, type IListing } from "./twin-names.js";

interface ITwin {
  member: string;
  product: string;
  chains: number;
  lastOn: string;
  oldListings: IListing[];
  newListings: IListing[];
}

const LISTINGS = `
  SELECT json_agg(json_build_object('chain', c.chain_id, 'name', c.name, 'size', c.size_amount::float8,
                                    'unit', c.size_unit)) AS listings
  FROM prices.chain_product c
  WHERE c.replaced_on IS NULL AND c.name IS NOT NULL
    AND EXISTS (SELECT 1 FROM prices.price_group x WHERE x.chain_product_id = c.id)`;

// Two barcodes that are both sold, where at least 2 chains moved a code from one to the other: a maker's new barcode
// reaches chains at different times. One chain alone was wrong too often (issue #938).
const TWINS = `
  WITH moved AS MATERIALIZED (
    SELECT o.product_id AS old_id, n.product_id AS new_id, count(DISTINCT o.chain_id)::int AS chains,
           max(o.replaced_on) AS last_on
    FROM prices.chain_product o
    JOIN LATERAL (SELECT x.product_id FROM prices.chain_product x WHERE x.chain_id = o.chain_id AND x.code = o.code
                  AND x.id <> o.id AND x.replaced_on IS NULL OFFSET 0) n ON true
    WHERE o.replaced_on IS NOT NULL
    GROUP BY o.product_id, n.product_id
    HAVING count(DISTINCT o.chain_id) >= 2)
  SELECT po.key AS member, pn.key AS product, m.chains, m.last_on::text AS "lastOn",
         a.listings AS "oldListings", b.listings AS "newListings"
  FROM moved m
  JOIN prices.product po ON po.id = m.old_id
  JOIN prices.product pn ON pn.id = m.new_id
  JOIN LATERAL (${LISTINGS} AND c.product_id = m.old_id) a ON a.listings IS NOT NULL
  JOIN LATERAL (${LISTINGS} AND c.product_id = m.new_id) b ON b.listings IS NOT NULL
  ORDER BY m.last_on, po.key, pn.key`;

const GTIN_14 = 14;

// A 14-digit barcode names a case of the product, not the piece on the shelf.
function isShelfBarcode(key: string): boolean {
  return key.length < GTIN_14 && namesOneProduct(key);
}

/** When chains moved both ways, the way more of them went, then the later one, says which barcode is newer. */
function isNewerWay(twin: ITwin, all: ITwin[]): boolean {
  const back = all.find(
    (other) => other.member === twin.product && other.product === twin.member,
  );

  if (!back) return true;
  if (back.chains !== twin.chains) return twin.chains > back.chains;
  if (back.lastOn !== twin.lastOn) return twin.lastOn > back.lastOn;

  return twin.member < twin.product;
}

/**
 * Joins two barcodes of one product while some chains still sell the old one, so one page shows every store
 * (owner, 2026-12-23: "Two chains switched (Recommended)"). An `apart` verdict in product-links.json always wins.
 */
export async function linkTwins(
  client: pg.PoolClient,
  verdicts: Verdict[] = VERDICTS,
): Promise<number> {
  // A link stays for good, so old prices must not decide what is still sold; the next import asks again.
  if (await groupsAreBehind(client)) return 0;

  const { rows } = await client.query<ITwin>(TWINS);
  const newer = rows.filter(
    (twin) =>
      isShelfBarcode(twin.member) &&
      isShelfBarcode(twin.product) &&
      isNewerWay(twin, rows),
  );
  // An old barcode that split into two new ones may stand for two variants, whichever of them it resembles.
  const twins = newer.filter(
    (twin) =>
      newer.filter((other) => other.member === twin.member).length === 1 &&
      describeOneProduct(twin.oldListings, twin.newListings),
  );

  return writeRuleLinks(
    client,
    twins.map(({ member, product, chains, lastOn }) => ({
      member,
      product,
      fromDay: lastOn,
      note: `${chains} chains moved to the new barcode, both still sold under matching names`,
    })),
    verdicts,
    { keepLinked: true },
  );
}
