import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import type pg from "pg";
import { BRAND_ONLY_PREFIX, CURRENT_NAMES } from "./brand-only.js";

// Never send a rejected title to a worker whose pack sizes might let it pass.
const SHOWN_NAMES = `
  SELECT json_build_object('key', n.product_key, 'sourceHash', n.source_hash, 'originalName', n.original_name,
           'originalBrand', n.original_brand, 'name', s.name, 'brand', n.brand,
           'model', CASE WHEN s.store_name IS NULL AND NOT starts_with(n.model, '${BRAND_ONLY_PREFIX}')
                         THEN '${BRAND_ONLY_PREFIX}' || n.model ELSE n.model END, 'sourceBatch', n.batch_id) AS line
  FROM prices.search_product s
  JOIN ${CURRENT_NAMES} n ON n.product_key = s.key
    AND ((s.store_name IS NOT NULL AND n.name = s.name) OR (s.store_name IS NULL AND s.brand_labelled
         AND n.batch_id = s.name_batch AND n.brand = s.brand))
    AND n.original_name = coalesce(s.store_name, s.name)
    AND n.original_brand IS NOT DISTINCT FROM
        CASE WHEN s.store_name IS NOT NULL OR s.brand_labelled THEN s.store_brand ELSE s.brand END
  ORDER BY n.product_key`;

const BRAND_LABELS = `
  SELECT json_build_object('labelledBrand', brand, 'label', label, 'onlyInTitle', only_in_title) AS line
  FROM catalogue.brand_label ORDER BY brand`;

/** Writes the file a release load reads; returns the digest the load is checked against. */
export async function exportNames(client: pg.PoolClient, path: string) {
  const lines: string[] = [];
  const counts = { names: 0, brands: 0 };

  // Names and labels from one moment, so a change in between cannot mix them.
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");

  try {
    for (const [kind, sql] of [
      ["names", SHOWN_NAMES],
      ["brands", BRAND_LABELS],
    ] as const) {
      const { rows } = await client.query<{ line: object }>(sql);

      for (const { line } of rows) lines.push(`${JSON.stringify(line)}\n`);

      counts[kind] = rows.length;
    }
  } finally {
    await client.query("COMMIT");
  }

  const hash = createHash("sha256");
  for (const line of lines) hash.update(line);

  // Written only after both reads worked, and never over an earlier export.
  await writeFile(path, lines, { flag: "wx" });

  return { ...counts, sha256: hash.digest("hex") };
}
