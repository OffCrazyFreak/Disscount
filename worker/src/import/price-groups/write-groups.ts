import type pg from "pg";

import { copyFileIn } from "../../db/copy.js";

import { GROUP_COLUMNS } from "./collect-groups.js";
import { saveGroupsVersion } from "./group-state.js";

/** Replaces the groups of the day's changed products, inside the day's transaction and after stage_change is loaded. */
export async function writeChangedGroups(
  client: pg.PoolClient,
  path: string,
  version: string,
) {
  await client.query(
    `CREATE TEMP TABLE stage_group (chain_product_id integer, price_cents integer, special_cents integer,
     store_ids integer[]) ON COMMIT DROP`,
  );
  await copyFileIn(client, "stage_group", GROUP_COLUMNS, path);
  // Autovacuum never analyzes a temporary table, and the joins below need its size.
  await client.query("ANALYZE stage_group");

  await client.query(
    `DELETE FROM prices.price_group g
     WHERE g.chain_product_id IN (SELECT cp FROM stage_change)
       AND NOT EXISTS (
         SELECT 1 FROM stage_group s
         WHERE (s.chain_product_id, s.price_cents, s.special_cents) = (g.chain_product_id, g.price_cents, g.special_cents))`,
  );
  await client.query(
    `INSERT INTO prices.price_group AS g (${GROUP_COLUMNS.join(", ")})
     SELECT ${GROUP_COLUMNS.join(", ")} FROM stage_group
     ON CONFLICT (chain_product_id, price_cents, special_cents) DO UPDATE SET store_ids = EXCLUDED.store_ids
     WHERE g.store_ids IS DISTINCT FROM EXCLUDED.store_ids`,
  );
  await saveGroupsVersion(client, version, false);
}
