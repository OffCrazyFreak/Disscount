import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { once } from "node:events";
import { finished } from "node:stream/promises";
import type pg from "pg";

// Exactly what search shows: the name matching each product's current store name and brand.
const SHOWN_NAMES = `
  SELECT json_build_object('key', n.product_key, 'sourceHash', n.source_hash, 'originalName', n.original_name,
           'originalBrand', n.original_brand, 'name', n.name, 'brand', n.brand, 'model', n.model, 'sourceBatch', n.batch_id) AS line
  FROM prices.search_product s
  JOIN catalogue.current_product_name n ON n.product_key = s.key
    AND n.original_name = coalesce(s.store_name, s.name)
    AND n.original_brand IS NOT DISTINCT FROM
        CASE WHEN s.store_name IS NOT NULL OR s.brand_labelled THEN s.store_brand ELSE s.brand END
  ORDER BY n.product_key`;

const BRAND_LABELS = `
  SELECT json_build_object('labelledBrand', brand, 'label', label, 'onlyInTitle', only_in_title) AS line
  FROM catalogue.brand_label ORDER BY brand`;

/** Writes the file a release load reads; returns the digest the load is checked against. */
export async function exportNames(client: pg.PoolClient, path: string) {
  const hash = createHash("sha256");
  const file = createWriteStream(path, { flags: "wx" });
  const counts = { names: 0, brands: 0 };

  // Names and labels from one moment, so a change in between cannot mix them.
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");

  try {
    for (const [kind, sql] of [
      ["names", SHOWN_NAMES],
      ["brands", BRAND_LABELS],
    ] as const) {
      const { rows } = await client.query<{ line: object }>(sql);

      for (const { line } of rows) {
        const text = `${JSON.stringify(line)}\n`;

        hash.update(text);
        if (!file.write(text)) await once(file, "drain");
      }

      counts[kind] = rows.length;
    }
  } finally {
    await client.query("COMMIT");
  }

  file.end();
  await finished(file);

  return { ...counts, sha256: hash.digest("hex") };
}
