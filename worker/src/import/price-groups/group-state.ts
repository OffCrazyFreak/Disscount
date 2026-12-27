import type pg from "pg";

import { latestImportedVersion } from "../../ledger.js";

async function groupsVersion(
  client: pg.Pool | pg.PoolClient,
): Promise<string | null> {
  const result = await client.query<{ version: string }>(
    "SELECT version FROM prices.price_group_state",
  );

  return result.rows[0]?.version ?? null;
}

/** Whether the groups hold the prices of this version; null is a database that never imported. */
export async function groupsMatch(
  client: pg.PoolClient,
  version: string | null,
) {
  return (await groupsVersion(client)) === version;
}

/** Whether the groups still hold an older version than the newest imported one. */
export async function groupsAreBehind(client: pg.Pool | pg.PoolClient) {
  const latest = await latestImportedVersion(client);

  return latest !== null && (await groupsVersion(client)) !== latest;
}

/** Marks the groups as behind, inside the transaction of a day they cannot follow, until they are filled again. */
export async function dropGroupsVersion(client: pg.PoolClient) {
  await client.query("DELETE FROM prices.price_group_state");
}

/** Runs inside the transaction that wrote the groups; a first import counts as a fill. */
export async function saveGroupsVersion(
  client: pg.PoolClient,
  version: string,
  isFilled: boolean,
) {
  await client.query(
    `INSERT INTO prices.price_group_state AS s (version, filled_at) VALUES ($1, now())
     ON CONFLICT (id) DO UPDATE
       SET version = EXCLUDED.version, filled_at = CASE WHEN $2 THEN EXCLUDED.filled_at ELSE s.filled_at END`,
    [version, isFilled],
  );
}
