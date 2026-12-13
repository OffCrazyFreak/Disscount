import type pg from "pg";

import { TAXONOMY } from "../catalogue/taxonomy.js";

import { productRows, type IKeyedRow } from "./product-rows.js";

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
export function unsureProducts(client: pg.PoolClient, limit: number | null) {
  return productRows<IUnsure>(
    client,
    `SELECT p.id, l.type_id AS type, l.probability,
            row_number() OVER (ORDER BY count(DISTINCT cp.chain_id) DESC, l.probability NULLS FIRST, p.key) AS position
     FROM catalogue.product_label l
     JOIN prices.product p ON p.key = l.product_key
     JOIN prices.chain_product cp ON cp.product_id = p.id AND cp.replaced_on IS NULL
     WHERE l.taxonomy_version = $1 AND l.source = 'local'
     GROUP BY p.id, l.type_id, l.probability
     ORDER BY position
     LIMIT $2`,
    [TAXONOMY.version, limit],
  );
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
