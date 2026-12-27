import { readFile } from "node:fs/promises";
import type pg from "pg";
import { z } from "zod";
import { stageNames, switchNames } from "./catalogue/names/batches.js";
import { createPool } from "./db/pool.js";
import { waitForRunLock } from "./db/run-lock.js";
import { log } from "./log.js";
import { rebuildSearch } from "./search/rebuild.js";

const idSchema = z.string().regex(/^[a-zA-Z0-9._-]{1,100}$/);
const args = z.union([
  z.tuple([z.literal("stage"), idSchema, z.string().min(1), z.string().min(1)]),
  z.tuple([z.enum(["activate", "rollback"]), idSchema]),
]);

async function run(
  client: pg.PoolClient,
  command: z.infer<typeof args>,
  audit: unknown,
) {
  const [action, id, path] = command;
  if (action === "stage") {
    const count = await stageNames(client, id, path, audit);
    log.info("names staged", { id, count });
    return;
  }
  const counts = await rebuildSearch(client, () =>
    switchNames(client, id, action === "activate"),
  );
  log.info("name batch changed", { id, action, ...counts });
}

async function readAudit(command: z.infer<typeof args>) {
  if (command[0] !== "stage") return null;
  return z
    .looseObject({ fileSha256: z.string() })
    .parse(JSON.parse(await readFile(command[3], "utf8")));
}

async function requireApproval(
  pool: pg.Pool,
  [action, id]: z.infer<typeof args>,
  digest?: string,
) {
  if (action === "rollback") return;
  const target = await pool.query(
    `SELECT FROM catalogue.product_name_approval a
        WHERE database_name=current_database() AND file_sha256=coalesce($1,
          (SELECT file_sha256 FROM catalogue.product_name_batch WHERE batch_id=$2)) LIMIT 1`,
    [digest, id],
  );
  if (!target.rowCount)
    throw new Error("No matching dev approval in target database");
}

async function main() {
  const command = args.parse(process.argv.slice(2));
  if (!/[-_]dev$/.test(process.env.PRICES_R2_BUCKET ?? ""))
    throw new Error("Name batches are limited to the dev worker");
  const audit = await readAudit(command);
  const pool = createPool("20min");
  try {
    await requireApproval(pool, command, audit?.fileSha256);
    const lock = await waitForRunLock(pool);
    try {
      const client = await pool.connect();
      try {
        await run(client, command, audit);
      } finally {
        client.release();
      }
    } finally {
      await lock.release();
    }
  } finally {
    await pool.end();
  }
}
try {
  await main();
} catch (error) {
  log.error("name batch failed", { error: String(error) });
  process.exitCode = 1;
}
