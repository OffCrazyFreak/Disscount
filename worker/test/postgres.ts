import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from "@testcontainers/postgresql";
import pg from "pg";
import { syncTaxonomy } from "../src/catalogue/taxonomy.js";

const MIGRATIONS = [
  "V15__prices_schema.sql",
  "V16__chain_price_history.sql",
  "V17__chain_codes_follow_their_barcode.sql",
  "V18__hold_a_barcode_switch_for_a_week.sql",
  "V20__product_links.sql",
  "V21__product_types_and_labels.sql",
  "V22__product_search.sql",
  "V23__croatian_search_dictionary.sql",
  "V26__category_listing_in_search.sql",
  "V29__store_pins.sql",
  "V30__store_hours.sql",
  "V31__store_hours_rejections_in_a_row.sql",
  "V32__store_source_dates.sql",
  "V33__chain_day_flagged_rows.sql",
  "V34__product_names_and_sizes.sql",
  "V36__links_made_by_the_barcode_rule.sql",
  "V41__search_variants_kept_apart.sql",
  "V42__search_results_ready_to_show.sql",
  "V43__store_hours_ready_to_send.sql",
  "V50__search_texts_kept_between_rebuilds.sql",
  "V51__product_name_batches.sql",
  "V54__price_groups.sql",
  "V56__brand_labels.sql",
  "V57__history_upload_progress.sql",
  "V60__allow_luna_product_labels.sql",
].map(
  (name) =>
    new URL(
      `../../backend/src/main/resources/db/migration/${name}`,
      import.meta.url,
    ),
);

const DATABASE_IMAGE = "pingai-db-test:worker";

// db/Dockerfile through the Docker CLI, since testcontainers itself is only an indirect dependency here.
let built: Promise<unknown> | undefined;

// A Postgres 17 with the prices schema exactly as Flyway's migrations make it, logged in as the owner.
export async function startPricesDatabase(): Promise<{
  container: StartedPostgreSqlContainer;
  pool: pg.Pool;
}> {
  built ??= promisify(execFile)("docker", [
    "build",
    "--quiet",
    "--tag",
    DATABASE_IMAGE,
    fileURLToPath(new URL("../../db", import.meta.url)),
  ]);
  await built;

  const container = await new PostgreSqlContainer(DATABASE_IMAGE)
    .withTmpFs({ "/var/lib/postgresql/data": "rw,size=512m" })
    .withResourcesQuota({ memory: 1 })
    .start();
  const pool = new pg.Pool({
    connectionString: container.getConnectionUri(),
    max: 4,
  });

  try {
    for (const migration of MIGRATIONS) {
      await pool.query(await readFile(migration, "utf8"));
    }
    const client = await pool.connect();
    try {
      await syncTaxonomy(client);
    } finally {
      client.release();
    }
  } catch (error) {
    await pool.end();
    await container.stop();
    throw error;
  }

  return { container, pool };
}
