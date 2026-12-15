import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";

import type pg from "pg";
import { z } from "zod";

import { currentTypeId, TAXONOMY } from "./taxonomy.js";

// One line of a labelling run's export: the product key, its type in the bundled taxonomy and who labelled it.
const labelSchema = z.object({
  key: z.string().min(1).max(50),
  type: z.string(),
  source: z.enum([
    "owner",
    "builder",
    "haiku",
    "luna",
    "decision1",
    "pair",
    "local",
  ]),
  level: z.number().int().min(1).max(3).nullable(),
  probability: z.number().min(0).max(1).nullable(),
  model: z.string().min(1),
  labelledOn: z.iso.date(),
});

export type Label = z.infer<typeof labelSchema>;

const BATCH = 10_000;

// A reviewed label beats a model's, whatever the order the runs are loaded in.
// Decision 1 and our model agreeing were right on 99.2% of checked products, so a pair outranks a single model (owner, 2026-12-12).
// Our model's unchecked first guess only fills a gap until a checked label arrives (#844, 2026-12-12).
const RANK =
  "CASE %s WHEN 'owner' THEN 4 WHEN 'builder' THEN 3 WHEN 'pair' THEN 2 WHEN 'local' THEN 0 ELSE 1 END";

interface IWritten {
  rekeyed: number;
  withoutProduct: number;
  written: number;
}

interface ILoaded extends IWritten {
  read: number;
  unknownType: number;
}

async function readLabels(
  path: string,
): Promise<{ labels: Label[]; unknownType: number }> {
  const known = new Set(
    TAXONOMY.aisles.flatMap((aisle) => aisle.types.map((type) => type.id)),
  );
  const labels: Label[] = [];
  let unknownType = 0;
  let line = 0;

  for await (const text of createInterface({
    input: createReadStream(path),
    crlfDelay: Infinity,
  })) {
    line++;

    if (text.trim() === "") continue;

    let parsed: unknown;

    try {
      parsed = JSON.parse(text);
    } catch (error) {
      throw new Error(`line ${line}: ${String(error)}`);
    }

    const label = labelSchema.safeParse(parsed);

    if (!label.success) {
      throw new Error(`line ${line}: ${label.error.message}`);
    }

    const type = currentTypeId(label.data.type);

    if (known.has(type)) {
      labels.push({ ...label.data, type });
    } else {
      unknownType++;
    }
  }

  return { labels, unknownType };
}

async function stage(client: pg.PoolClient, labels: Label[]) {
  await client.query(
    `CREATE TEMP TABLE stage_label (key text, type_id text, source text, level smallint, probability real, model text,
       labelled_on date) ON COMMIT DROP`,
  );

  for (let start = 0; start < labels.length; start += BATCH) {
    const batch = labels.slice(start, start + BATCH);

    await client.query(
      `INSERT INTO stage_label SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::smallint[], $5::real[],
         $6::text[], $7::date[])`,
      [
        batch.map((label) => label.key),
        batch.map((label) => label.type),
        batch.map((label) => label.source),
        batch.map((label) => label.level),
        batch.map((label) => label.probability),
        batch.map((label) => label.model),
        batch.map((label) => label.labelledOn),
      ],
    );
  }
}

/**
 * Writes labels into catalogue.product_label for the bundled taxonomy version. A label for a key the prices no longer
 * use moves to the one current product whose chain lists that barcode (an in-store number now keyed `<chain>:<code>`);
 * a label of the same or a higher source rank replaces the stored one.
 */
export async function writeLabels(
  client: pg.PoolClient,
  labels: Label[],
): Promise<IWritten> {
  await client.query("BEGIN");

  try {
    await stage(client, labels);

    const rekeyed = await client.query(
      `UPDATE stage_label s SET key = m.new_key
       FROM (
         SELECT s.key AS old_key, min(p.key) AS new_key
         FROM stage_label s
         JOIN prices.chain_product cp ON btrim(cp.barcode) = s.key AND cp.replaced_on IS NULL
         JOIN prices.product p ON p.id = cp.product_id
         WHERE NOT EXISTS (SELECT 1 FROM prices.product x WHERE x.key = s.key)
         GROUP BY s.key HAVING count(DISTINCT p.key) = 1) m
       WHERE s.key = m.old_key`,
    );
    // Kept, since a product can come back, but counted, so a load that matched few keys shows in the log.
    const withoutProduct = await client.query<{ count: string }>(
      `SELECT count(DISTINCT key) FROM stage_label s WHERE NOT EXISTS (SELECT 1 FROM prices.product p WHERE p.key = s.key)`,
    );
    const written = await client.query(
      `INSERT INTO catalogue.product_label
         (product_key, taxonomy_version, type_id, source, level, probability, model, labelled_on)
       SELECT DISTINCT ON (key) key, $1, type_id, source, level, probability, model, labelled_on
       FROM stage_label ORDER BY key, ${RANK.replace("%s", "source")} DESC, labelled_on DESC
       ON CONFLICT (product_key, taxonomy_version) DO UPDATE SET type_id = excluded.type_id, source = excluded.source,
         level = excluded.level, probability = excluded.probability, model = excluded.model,
         labelled_on = excluded.labelled_on
       WHERE ${RANK.replace("%s", "excluded.source")} >= ${RANK.replace("%s", "product_label.source")}
         AND (product_label.type_id, product_label.source, product_label.level, product_label.probability,
              product_label.model, product_label.labelled_on) IS DISTINCT FROM
             (excluded.type_id, excluded.source, excluded.level, excluded.probability, excluded.model,
              excluded.labelled_on)`,
      [TAXONOMY.version],
    );

    await client.query("COMMIT");

    return {
      rekeyed: rekeyed.rowCount ?? 0,
      withoutProduct: Number(withoutProduct.rows[0]!.count),
      written: written.rowCount ?? 0,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

/** Loads a labelling run's export (one JSON label per line) through `writeLabels`. */
export async function loadLabels(
  client: pg.PoolClient,
  path: string,
): Promise<ILoaded> {
  const { labels, unknownType } = await readLabels(path);

  return {
    read: labels.length + unknownType,
    unknownType,
    ...(await writeLabels(client, labels)),
  };
}
