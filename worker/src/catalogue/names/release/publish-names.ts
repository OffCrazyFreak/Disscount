import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type pg from "pg";
import { z } from "zod";

const nameLine = z.strictObject({
  key: z.string().min(1),
  sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
  originalName: z.string(),
  originalBrand: z.string().nullable(),
  name: z.string().min(1),
  brand: z.string().min(1).nullable(),
  model: z.string().min(1),
  sourceBatch: z.string().min(1),
});

const brandLine = z.strictObject({
  labelledBrand: z.string(),
  label: z.string().min(1).nullable(),
  onlyInTitle: z.boolean(),
});

/** Reads the whole file and refuses it unless it is the one whose digest the operator gives. */
export async function readRelease(path: string, sha256: string) {
  const content = await readFile(path);

  if (createHash("sha256").update(content).digest("hex") !== sha256)
    throw new Error("File differs from the exported one");

  const names: z.infer<typeof nameLine>[] = [];
  const brands: z.infer<typeof brandLine>[] = [];

  for (const line of content.toString("utf8").split("\n")) {
    if (!line) continue;

    const row = JSON.parse(line) as object;

    if ("labelledBrand" in row) brands.push(brandLine.parse(row));
    else names.push(nameLine.parse(row));
  }

  return { names, brands };
}

const BATCH = 5_000;

/** Only rows that would change something are written, so loading a newer export again stays small. */
export async function publishNames(
  client: pg.PoolClient,
  loadId: string,
  { names, brands }: Awaited<ReturnType<typeof readRelease>>,
) {
  for (let start = 0; start < names.length; start += BATCH) {
    await client.query(
      `INSERT INTO catalogue.published_name
         (load_id, product_key, source_hash, original_name, original_brand, name, brand, model, source_batch)
       SELECT $1, key, "sourceHash", "originalName", "originalBrand", name, brand, model, "sourceBatch"
       FROM jsonb_to_recordset($2::jsonb) AS x(key text, "sourceHash" text, "originalName" text,
         "originalBrand" text, name text, brand text, model text, "sourceBatch" text)
       WHERE NOT EXISTS (
         SELECT FROM (SELECT * FROM catalogue.published_name l WHERE l.product_key = x.key
                      ORDER BY l.published_at DESC LIMIT 1) p
         WHERE p.source_hash = x."sourceHash" AND p.original_name = x."originalName"
           AND p.original_brand IS NOT DISTINCT FROM x."originalBrand"
           AND p.name = x.name AND p.brand IS NOT DISTINCT FROM x.brand)`,
      [loadId, JSON.stringify(names.slice(start, start + BATCH))],
    );
  }

  // A label already there stays, so unpublishing takes back exactly what this load added.
  await client.query(
    `INSERT INTO catalogue.brand_label (brand, label, only_in_title, load_id)
     SELECT "labelledBrand", label, "onlyInTitle", $1 FROM jsonb_to_recordset($2::jsonb)
       AS x("labelledBrand" text, label text, "onlyInTitle" boolean)
     ON CONFLICT (brand) DO NOTHING`,
    [loadId, JSON.stringify(brands)],
  );
}

/** How many of a load's names search shows now; the rest met other store text here. */
export async function shownNames(client: pg.PoolClient, loadId: string) {
  const result = await client.query<{ shown: number }>(
    `SELECT count(*)::integer AS shown FROM catalogue.current_product_name n
     JOIN prices.search_product s ON s.key = n.product_key AND s.name = n.name
     WHERE n.batch_id = $1`,
    [loadId],
  );

  return result.rows[0]!.shown;
}

export async function unpublishNames(client: pg.PoolClient, loadId: string) {
  const names = await client.query(
    "DELETE FROM catalogue.published_name WHERE load_id = $1",
    [loadId],
  );
  const labels = await client.query(
    "DELETE FROM catalogue.brand_label WHERE load_id = $1",
    [loadId],
  );

  if (!names.rowCount && !labels.rowCount)
    throw new Error("Nothing under that load id");
}
