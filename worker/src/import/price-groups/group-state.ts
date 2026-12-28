import type pg from "pg";

import { versionId } from "../../ledger.js";

/** Whether the groups hold the prices of this version; null is a database that never imported. */
export async function groupsMatch(
  client: pg.PoolClient,
  version: string | null,
) {
  const result = await client.query<{ version: string }>(
    "SELECT version FROM prices.price_group_state",
  );

  return (result.rows[0]?.version ?? null) === version;
}

/** Whether the groups miss the newest imported version; one statement, since an import may commit meanwhile. */
export async function groupsAreBehind(db: pg.Pool | pg.PoolClient) {
  const result = await db.query<{
    data_date: string;
    updated: Date;
    version: string | null;
  }>(
    `SELECT to_char(a.data_date, 'YYYY-MM-DD') AS data_date, a.updated, s.version
     FROM prices.archive_version a LEFT JOIN prices.price_group_state s ON true
     ORDER BY a.data_date DESC, a.updated DESC LIMIT 1`,
  );
  const latest = result.rows[0];

  return (
    latest !== undefined &&
    latest.version !==
      versionId({
        date: latest.data_date,
        updated: latest.updated.toISOString(),
      })
  );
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
