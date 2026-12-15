import type pg from "pg";

import { TAXONOMY } from "../catalogue/taxonomy.js";

import { productRows, type IKeyedRow } from "./product-rows.js";

interface IUnsure extends IKeyedRow {
  type: string;
  probability: number | null;
  lists: number;
  watchlists: number;
}

const COLUMNS = [
  "key",
  "type",
  "probability",
  "lists",
  "watchlists",
  "chain_count",
  "names",
  "brand",
  "chain_categories",
  "chains",
];

/**
 * Products whose only type is our model's unchecked guess (`local`), for the weekly or monthly Haiku or Luna sessions of the
 * labelling run: on more shopping lists first, then watchlists, chains and the least sure guess (owner, 2026-12-13).
 */
export function unsureProducts(client: pg.PoolClient, limit: number | null) {
  return productRows<IUnsure>(
    client,
    `WITH lists AS (
       SELECT coalesce(link.product_key, i.ean) AS key, count(DISTINCT i.shopping_list_id)::int AS n
       FROM app.shopping_list_item i
       JOIN app.shopping_list l ON l.id = i.shopping_list_id AND l.deleted_at IS NULL
       LEFT JOIN catalogue.current_link link ON link.member_key = i.ean
       WHERE i.deleted_at IS NULL AND i.ean IS NOT NULL
       GROUP BY 1),
     watched AS (
       SELECT coalesce(link.product_key, w.product_api_id) AS key, count(*)::int AS n
       FROM app.watchlist_item w LEFT JOIN catalogue.current_link link ON link.member_key = w.product_api_id
       WHERE w.deleted_at IS NULL
       GROUP BY 1)
     SELECT p.id, l.type_id AS type, l.probability,
            coalesce(max(lists.n), 0) AS lists, coalesce(max(watched.n), 0) AS watchlists,
            row_number() OVER (ORDER BY coalesce(max(lists.n), 0) DESC, coalesce(max(watched.n), 0) DESC,
                                        count(DISTINCT cp.chain_id) DESC, l.probability NULLS FIRST, p.key) AS position
     FROM catalogue.product_label l
     JOIN prices.product p ON p.key = l.product_key
     JOIN prices.chain_product cp ON cp.product_id = p.id AND cp.replaced_on IS NULL
     LEFT JOIN lists ON lists.key = p.key
     LEFT JOIN watched ON watched.key = p.key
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
      row.lists,
      row.watchlists,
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
