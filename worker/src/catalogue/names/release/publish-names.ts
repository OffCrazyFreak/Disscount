import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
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

// One line at a time: the whole catalogue's names parsed at once took over 500 MB of the worker's memory. The digest
// is checked on every read, so a file changed while the load waited for the import lock is refused too.
async function* releaseRows(path: string, sha256: string) {
  const hash = createHash("sha256");
  const lines = createInterface({
    input: createReadStream(path),
    crlfDelay: Infinity,
  });

  for await (const line of lines) {
    hash.update(`${line}\n`);

    if (!line) continue;

    const row = JSON.parse(line) as object;

    yield "labelledBrand" in row
      ? { brand: brandLine.parse(row) }
      : { name: nameLine.parse(row) };
  }

  if (hash.digest("hex") !== sha256)
    throw new Error("File differs from the exported one");
}

/** Checks every line, and refuses the file unless it is the one whose digest the operator gives. */
export async function readRelease(path: string, sha256: string) {
  const brands: z.infer<typeof brandLine>[] = [];
  let names = 0;

  for await (const row of releaseRows(path, sha256)) {
    if (row.brand) brands.push(row.brand);
    else names += 1;
  }

  return { path, sha256, names, brands };
}

const BATCH = 5_000;

async function* nameBatches(path: string, sha256: string) {
  let batch: z.infer<typeof nameLine>[] = [];

  for await (const { name } of releaseRows(path, sha256)) {
    if (!name || batch.push(name) < BATCH) continue;

    yield batch;
    batch = [];
  }

  if (batch.length > 0) yield batch;
}

async function insertNames(
  client: pg.PoolClient,
  loadId: string,
  names: z.infer<typeof nameLine>[],
) {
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
    [loadId, JSON.stringify(names)],
  );
}

/** Run it in a transaction: a changed file fails at its end. Only rows that would change something are written. */
export async function publishNames(
  client: pg.PoolClient,
  loadId: string,
  { path, sha256, brands }: Awaited<ReturnType<typeof readRelease>>,
) {
  for await (const names of nameBatches(path, sha256))
    await insertNames(client, loadId, names);

  // A label already there stays, so unpublishing takes back exactly what this load added.
  await client.query(
    `INSERT INTO catalogue.brand_label (brand, label, only_in_title, load_id)
     SELECT "labelledBrand", label, "onlyInTitle", $1 FROM jsonb_to_recordset($2::jsonb)
       AS x("labelledBrand" text, label text, "onlyInTitle" boolean)
     ON CONFLICT (brand) DO NOTHING`,
    [loadId, JSON.stringify(brands)],
  );
}

/** How many of the file's names search shows now, whichever load stored them; the rest met other store text here. */
export async function shownNames(
  client: pg.PoolClient,
  { path, sha256 }: Awaited<ReturnType<typeof readRelease>>,
) {
  let shown = 0;

  for await (const names of nameBatches(path, sha256)) {
    const result = await client.query<{ shown: number }>(
      `SELECT count(*)::integer AS shown FROM jsonb_to_recordset($1::jsonb) AS x(key text, name text)
       JOIN prices.search_product s ON s.key = x.key AND s.name = x.name`,
      [JSON.stringify(names)],
    );

    shown += result.rows[0]!.shown;
  }

  return shown;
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
