import type pg from "pg";

import { BOSO_BEER, isChainScopedBarcode, productKey } from "./product-key.js";

interface ICurrentRow {
  id: number;
  code: string;
  key: string;
}

// Canonical keys that may be in-store numbers or placeholders: a kept leading zero, a 2, a 9, a 12-digit 4 (padded 04),
// or a GTIN-14.
const CANDIDATES = `
  SELECT c.id, c.code, p.key FROM prices.chain_product c JOIN prices.product p ON p.id = c.product_id
  WHERE c.chain_id = $1 AND c.replaced_on IS NULL AND p.key ~ '^[0-9]{8,}$'
    AND (p.key ~ '^[029]' OR p.key ~ '^4[0-9]{11}$' OR length(p.key) >= 14)`;

// Keep the row ID used by price history. If the beer already has a row, link its earlier history to the same chart.
async function moveBosoBeer(client: pg.PoolClient, chainId: number) {
  const { code, listed, actual } = BOSO_BEER;
  const collision = await client.query<{ id: number; taken: boolean }>(
    `
 SELECT cp.id, EXISTS (
   SELECT 1 FROM prices.chain_product other JOIN prices.product target ON target.id=other.product_id
   WHERE other.chain_id=$1 AND other.code=$2 AND target.key=$4
 ) AS taken
 FROM prices.chain_product cp JOIN prices.product p ON p.id=cp.product_id
 WHERE cp.chain_id=$1 AND cp.code=$2 AND p.key=$3`,
    [chainId, code, listed, actual],
  );
  const row = collision.rows[0];
  if (!row) return 0;
  const key = row.taken ? `boso:${code}-history-${row.id}` : actual;
  await client.query(
    "INSERT INTO prices.product (key) VALUES ($1) ON CONFLICT (key) DO NOTHING",
    [key],
  );
  await client.query(
    `UPDATE prices.chain_product SET product_id=(SELECT id FROM prices.product WHERE key=$1) WHERE id=$2`,
    [key, row.id],
  );
  if (row.taken) {
    await client.query(
      `INSERT INTO catalogue.product_link (member_key, product_key, method, from_day, note)
       SELECT $1, $2, 'rule', first_seen, 'Boso Ožujsko 2 l, earlier prices'
       FROM prices.chain_product WHERE id=$3`,
      [key, actual, row.id],
    );
  }
  return 1;
}

/**
 * Moves the chain's codes still on an in-store or placeholder barcode onto their `chain:code` product, once, when the
 * key rule changes: the code keeps its row, so its prices and history move with it. A code that already had a row on
 * that product switches to it, as on a barcode change. Without this a code would wait 7 files on the old key.
 */
export async function moveChainScopedCodes(
  client: pg.PoolClient,
  chain: string,
  chainId: number,
  dataDate: string,
): Promise<number> {
  const corrected = chain === "boso" ? await moveBosoBeer(client, chainId) : 0;
  const current = await client.query<ICurrentRow>(CANDIDATES, [chainId]);
  const moves = current.rows.flatMap((row) => {
    const key = productKey(chain, row.code, null);

    return key && isChainScopedBarcode(row.key) ? [{ ...row, key }] : [];
  });

  if (moves.length === 0) {
    return corrected;
  }

  await client.query(
    "CREATE TEMP TABLE stage_move (id integer, code text, key text) ON COMMIT DROP",
  );
  await client.query(
    "INSERT INTO stage_move SELECT * FROM unnest($1::integer[], $2::text[], $3::text[])",
    [moves.map((m) => m.id), moves.map((m) => m.code), moves.map((m) => m.key)],
  );
  await client.query(
    `INSERT INTO prices.product (key) SELECT DISTINCT m.key FROM stage_move m
     WHERE NOT EXISTS (SELECT 1 FROM prices.product p WHERE p.key = m.key)`,
  );
  // A code that once had its own row on the target product switches back to it, retired first, because only one row
  // per code may be current.
  await client.query(
    `CREATE TEMP TABLE stage_earlier ON COMMIT DROP AS
     SELECT m.id AS current_id, o.id AS earlier_id FROM stage_move m
     JOIN prices.product p ON p.key = m.key
     JOIN prices.chain_product o ON o.chain_id = $1 AND o.code = m.code AND o.product_id = p.id`,
    [chainId],
  );
  await client.query(
    `UPDATE prices.chain_product c SET replaced_on = $1::date
     FROM stage_earlier e WHERE c.id = e.current_id`,
    [dataDate],
  );
  await client.query(
    `UPDATE prices.chain_product c SET replaced_on = NULL, missing_files = 0, missing_on = NULL
     FROM stage_earlier e WHERE c.id = e.earlier_id`,
  );
  await client.query(
    `UPDATE prices.chain_product c SET product_id = p.id, missing_files = 0, missing_on = NULL
     FROM stage_move m JOIN prices.product p ON p.key = m.key
     WHERE c.id = m.id AND c.replaced_on IS NULL`,
  );
  await client.query("DROP TABLE stage_move, stage_earlier");

  return moves.length + corrected;
}
