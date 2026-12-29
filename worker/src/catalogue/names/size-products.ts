import type pg from "pg";

import { chooseSize } from "./choose-size.js";
import { reviewedTitle } from "./reviewed-listings.js";
import { cleanName } from "./clean-name.js";

// Raise it when the parser or the name rules change, so every chain product is sized again.
export const SIZE_VERSION = 8;

const BATCH = 20_000;

interface IRow {
  id: number;
  chain: string;
  name: string;
  barcode: string | null;
  brand: string | null;
  unit: string | null;
  quantity: string | null;
  unit_price_size: number | null;
}

async function sizeBatch(pool: pg.Pool, first: boolean): Promise<number> {
  const { rows } = await pool.query<IRow>(
    `SELECT cp.id, c.code AS chain, cp.barcode, cp.name, cp.brand, cp.unit, cp.quantity, cp.unit_price_size::float8 AS unit_price_size
     FROM prices.chain_product cp JOIN prices.chain c ON c.id = cp.chain_id
     WHERE cp.replaced_on IS NULL AND cp.name IS NOT NULL AND cp.sized_version IS DISTINCT FROM $1
     ORDER BY cp.id LIMIT $2`,
    [SIZE_VERSION, BATCH],
  );
  if (!rows.length) return 0;

  // Persist the rebuild request before the first update, even if the worker restarts after the last batch.
  if (first)
    await pool.query(
      "UPDATE prices.search_state SET results_prepared = false WHERE results_prepared",
    );

  const sized = rows.map((row) => ({
    id: row.id,
    name:
      reviewedTitle(row.chain, row.barcode, row.name, row.unit) ??
      cleanName(row.name, row.brand),
    ...chooseSize({
      chain: row.chain,
      barcode: row.barcode,
      name: row.name,
      unit: row.unit,
      quantity: row.quantity,
      unitPriceSize: row.unit_price_size,
    }),
  }));

  await pool.query(
    `UPDATE prices.chain_product c
     SET display_name = u.name, size_amount = u.amount, size_unit = u.unit, size_source = u.source, sized_version = $1
     FROM unnest($2::integer[], $3::text[], $4::numeric[], $5::text[], $6::text[]) AS u(id, name, amount, unit, source)
     WHERE c.id = u.id`,
    [
      SIZE_VERSION,
      sized.map((row) => row.id),
      sized.map((row) => row.name),
      sized.map((row) => row.size?.amount ?? null),
      sized.map((row) => row.size?.unit ?? null),
      sized.map((row) => row.source),
    ],
  );

  return rows.length;
}

/** Cleans the name and sizes every chain product the current parser has not seen, and returns how many it did. */
export async function sizeChainProducts(pool: pg.Pool): Promise<number> {
  let total = 0;

  for (
    let done = await sizeBatch(pool, true);
    done > 0;
    done = await sizeBatch(pool, false)
  ) {
    total += done;
  }

  return total;
}
