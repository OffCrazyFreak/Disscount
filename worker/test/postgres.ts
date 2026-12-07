import { readFile } from "node:fs/promises";

import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from "@testcontainers/postgresql";
import pg from "pg";

const MIGRATION = new URL(
  "../../backend/src/main/resources/db/migration/V15__prices_schema.sql",
  import.meta.url,
);

// A Postgres 17 with the prices schema exactly as Flyway makes it, logged in as the owner.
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
    await pool.query(await readFile(MIGRATION, "utf8"));
  } catch (error) {
    await pool.end();
    await container.stop();
    throw error;
  }

  return { container, pool };
}
