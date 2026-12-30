import type pg from "pg";
import { inTransaction } from "../db/transaction.js";
import { z } from "zod";

import previousFile from "./previous-taxonomy.json" with { type: "json" };
import taxonomyFile from "./taxonomy-v3.json" with { type: "json" };

const productTypeSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  hr: z.string().min(1),
  en: z.string().min(1),
  coicop: z.string().nullable(),
  off: z.string().nullable(),
  termsHr: z.array(z.string()),
});

const taxonomySchema = z.object({
  version: z.string(),
  // A type folded into another (owner, 2026-12-15): its labels and model guesses move to the type that stays.
  merged: z.record(z.string(), z.string()).default({}),
  aisles: z.array(
    z.object({
      id: z.string().regex(/^[a-z0-9-]+$/),
      hr: z.string().min(1),
      en: z.string().min(1),
      types: z.array(productTypeSchema).min(1),
    }),
  ),
});

export type Taxonomy = z.infer<typeof taxonomySchema>;

// The taxonomy the worker ships with (price platform plan, step 5 B), made from the owner-reviewed taxonomy file.
export const PREVIOUS_TAXONOMY: Taxonomy = taxonomySchema.parse(previousFile);
export const TAXONOMY: Taxonomy = taxonomySchema.parse(taxonomyFile);

/** The type a label or guess belongs to now, following a merge. */
export function currentTypeId(
  id: string,
  taxonomy: Taxonomy = TAXONOMY,
): string {
  return taxonomy.merged[id] ?? id;
}

/**
 * Makes catalogue.aisle and catalogue.product_type match the bundled taxonomy: new and changed rows are written, and a
 * type or aisle the file no longer has goes. A label of a merged type moves to the type it was merged into; other labels
 * keep their type id and taxonomy version, so none is lost.
 */
export async function syncTaxonomy(
  client: pg.PoolClient,
  taxonomy: Taxonomy = TAXONOMY,
): Promise<void> {
  return inTransaction(client, () => writeTaxonomy(client, taxonomy));
}

export async function isInstalled(client: pg.PoolClient, taxonomy: Taxonomy) {
  const mismatch = await client.query(
    `SELECT 1 WHERE NOT EXISTS (SELECT FROM catalogue.aisle)
       OR EXISTS (SELECT FROM catalogue.aisle WHERE taxonomy_version <> $1)
       OR NOT EXISTS (SELECT FROM catalogue.product_type)
       OR EXISTS (SELECT FROM catalogue.product_type WHERE taxonomy_version <> $1)`,
    [taxonomy.version],
  );
  return mismatch.rowCount === 0;
}

export async function writeTaxonomy(client: pg.PoolClient, taxonomy: Taxonomy) {
  const aisles = taxonomy.aisles;
  const types = aisles.flatMap((aisle) =>
    aisle.types.map((type, position) => ({
      ...type,
      aisle: aisle.id,
      position,
    })),
  );

  await client.query(
    `INSERT INTO catalogue.aisle (id, position, name_hr, name_en, taxonomy_version)
       SELECT * FROM unnest($1::text[], $2::smallint[], $3::text[], $4::text[], $5::text[])
       ON CONFLICT (id) DO UPDATE SET position = excluded.position, name_hr = excluded.name_hr,
         name_en = excluded.name_en, taxonomy_version = excluded.taxonomy_version
       WHERE (aisle.position, aisle.name_hr, aisle.name_en, aisle.taxonomy_version) IS DISTINCT FROM
             (excluded.position, excluded.name_hr, excluded.name_en, excluded.taxonomy_version)`,
    [
      aisles.map((aisle) => aisle.id),
      aisles.map((_, position) => position),
      aisles.map((aisle) => aisle.hr),
      aisles.map((aisle) => aisle.en),
      aisles.map(() => taxonomy.version),
    ],
  );
  await client.query(
    `INSERT INTO catalogue.product_type
         (id, aisle_id, position, name_hr, name_en, coicop, off_category, terms_hr, taxonomy_version)
       SELECT id, aisle_id, position, name_hr, name_en, coicop, off_category,
              coalesce(array(SELECT jsonb_array_elements_text(terms)), '{}'), $9
       FROM unnest($1::text[], $2::text[], $3::smallint[], $4::text[], $5::text[], $6::text[], $7::text[], $8::jsonb[])
         AS t(id, aisle_id, position, name_hr, name_en, coicop, off_category, terms)
       ON CONFLICT (id) DO UPDATE SET aisle_id = excluded.aisle_id, position = excluded.position,
         name_hr = excluded.name_hr, name_en = excluded.name_en, coicop = excluded.coicop,
         off_category = excluded.off_category, terms_hr = excluded.terms_hr,
         taxonomy_version = excluded.taxonomy_version
       WHERE (product_type.aisle_id, product_type.position, product_type.name_hr, product_type.name_en,
              product_type.coicop, product_type.off_category, product_type.terms_hr, product_type.taxonomy_version)
             IS DISTINCT FROM
             (excluded.aisle_id, excluded.position, excluded.name_hr, excluded.name_en, excluded.coicop,
              excluded.off_category, excluded.terms_hr, excluded.taxonomy_version)`,
    [
      types.map((type) => type.id),
      types.map((type) => type.aisle),
      types.map((type) => type.position),
      types.map((type) => type.hr),
      types.map((type) => type.en),
      types.map((type) => type.coicop),
      types.map((type) => type.off),
      types.map((type) => JSON.stringify(type.termsHr)),
      taxonomy.version,
    ],
  );
  await client.query(
    `UPDATE catalogue.product_label AS label SET type_id = merge.target
       FROM unnest($1::text[], $2::text[]) AS merge(source, target)
       WHERE label.type_id = merge.source AND label.taxonomy_version = $3`,
    [
      Object.keys(taxonomy.merged),
      Object.values(taxonomy.merged),
      taxonomy.version,
    ],
  );
  await client.query(
    "DELETE FROM catalogue.product_type WHERE NOT (id = ANY($1::text[]))",
    [types.map((type) => type.id)],
  );
  await client.query(
    "DELETE FROM catalogue.aisle WHERE NOT (id = ANY($1::text[]))",
    [aisles.map((aisle) => aisle.id)],
  );
}
