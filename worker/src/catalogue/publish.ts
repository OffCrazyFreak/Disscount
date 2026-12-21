import type pg from "pg";

import { inTransaction } from "../db/transaction.js";
import { rebuildSearch } from "../search/rebuild.js";
import { stageRelease } from "./labels.js";
import { TAXONOMY, writeTaxonomy, type Taxonomy } from "./taxonomy.js";

// Callers hold the prices run lock while writers are drained. Labels are staged by version.
export function publishCatalogue(
  client: pg.PoolClient,
  taxonomy: Taxonomy,
  path?: string,
) {
  return inTransaction(client, async () => {
    if (path && taxonomy !== TAXONOMY)
      throw new Error("Cannot import labels during restore");
    const staged = path ? await stageRelease(client, path) : undefined;
    await writeTaxonomy(client, taxonomy);
    if (taxonomy === TAXONOMY) {
      const invalid = await client.query(
        `SELECT 1 FROM catalogue.product_label l
       WHERE taxonomy_version = $1 AND NOT EXISTS (
         SELECT 1 FROM catalogue.product_type t WHERE t.id = l.type_id AND t.taxonomy_version = $1
       ) LIMIT 1`,
        [taxonomy.version],
      );
      if (invalid.rowCount)
        throw new Error("Unmapped category in staged labels");
    }
    const rebuilt = await rebuildSearch(client, taxonomy);
    if (path) {
      if (rebuilt.products === 0)
        throw new Error("Cannot publish against an empty search index");
      const missing = await client.query(
        "SELECT 1 FROM prices.search_product WHERE type_id IS NULL LIMIT 1",
      );
      if (missing.rowCount)
        throw new Error("Searchable products lack replacement labels");
    }
    return { staged, ...rebuilt };
  });
}
