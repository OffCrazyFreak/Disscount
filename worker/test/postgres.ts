import { readFile } from "node:fs/promises";

import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from "@testcontainers/postgresql";
import pg from "pg";

const MIGRATIONS = [
  "V15__prices_schema.sql",
  "V16__chain_price_history.sql",
  "V17__chain_codes_follow_their_barcode.sql",
  "V18__hold_a_barcode_switch_for_a_week.sql",
  "V20__product_links.sql",
  "V21__product_types_and_labels.sql",
  "V22__product_search.sql",
].map(
  (name) =>
    new URL(
      `../../backend/src/main/resources/db/migration/${name}`,
      import.meta.url,
    ),
);

// A Postgres 17 with the prices schema exactly as Flyway's migrations make it, logged in as the owner.
export async function startPricesDatabase(): Promise<{
  container: StartedPostgreSqlContainer;
  pool: pg.Pool;
}> {
  const container = await new PostgreSqlContainer("postgres:17-alpine").start();
  const pool = new pg.Pool({
    connectionString: container.getConnectionUri(),
    max: 4,
  });

  try {
    for (const migration of MIGRATIONS) {
      await pool.query(await readFile(migration, "utf8"));
    }
  } catch (error) {
    await pool.end();
    await container.stop();
    throw error;
  }

  return { container, pool };
}
