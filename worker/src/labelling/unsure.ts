import type pg from "pg";

import { TAXONOMY } from "../catalogue/taxonomy.js";

import { PRODUCT_ROWS, trimmed, type IKeyedRow } from "./product-rows.js";

interface IUnsure extends IKeyedRow {
  type: string;
  probability: number | null;
}

const COLUMNS = [
  "key",
  "type",
  "probability",
  "chain_count",
  "names",
  "brand",
  "chain_categories",
  "chains",
];

/**
 * Products whose only type is our model's unchecked guess (`local`), for the weekly or monthly Haiku sessions of the
 * labelling run: sold in more chains first, then the least sure guess first.
 */
export async function unsureProducts(
  client: pg.PoolClient,
  limit: number | null,
) {
  const result = await client.query<IUnsure>(
    `WITH rows AS (
       ${PRODUCT_ROWS}
       WHERE EXISTS (SELECT 1 FROM catalogue.product_label l
                     WHERE l.product_key = p.key AND l.taxonomy_version = $1 AND l.source = 'local')
       GROUP BY p.id)
     SELECT rows.*, l.type_id AS type, l.probability
     FROM rows JOIN catalogue.product_label l ON l.product_key = rows.key AND l.taxonomy_version = $1
     ORDER BY rows."chainCount" DESC, l.probability NULLS FIRST, rows.key
     LIMIT $2`,
    [TAXONOMY.version, limit],
  );

  return result.rows.map(trimmed);
}

// Tabs and line breaks inside a chain's name would break the columns.
function cell(value: string | number | null) {
  return String(value ?? "").replace(/[\t\r\n]+/g, " ");
}

export function unsureTsv(rows: IUnsure[]) {
  const lines = rows.map((row) =>
    [
      row.key,
      row.type,
      row.probability,
      row.chainCount,
      row.names.join(" | "),
      row.brand,
      (row.chainCategories ?? []).join(" | "),
      row.chains,
    ]
      .map(cell)
      .join("\t"),
  );

  return [COLUMNS.join("\t"), ...lines].join("\n");
}
