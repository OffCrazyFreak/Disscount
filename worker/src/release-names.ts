import { z } from "zod";

import { exportNames } from "./catalogue/names/release/export-names.js";
import {
  publishNames,
  readRelease,
  shownNames,
  unpublishNames,
} from "./catalogue/names/release/publish-names.js";
import { createPool } from "./db/pool.js";
import { waitForRunLock } from "./db/run-lock.js";
import { log } from "./log.js";
import { rebuildSearch } from "./search/rebuild.js";

const loadId = z
  .string()
  .regex(/^[a-zA-Z0-9._-]{1,100}$/)
  .refine((id) => !id.startsWith("nightly-"), "that name is the worker's own");
const args = z.union([
  z.tuple([z.literal("export"), z.string().min(1)]),
  z.tuple([
    z.literal("publish"),
    loadId,
    z.string().min(1),
    z.string().regex(/^[a-f0-9]{64}$/),
  ]),
  z.tuple([z.literal("unpublish"), loadId]),
]);

async function main() {
  const command = args.parse(process.argv.slice(2));
  const pool = createPool("20min");

  try {
    // Read and checked before the lock, so a wrong file holds no import back.
    const release =
      command[0] === "publish"
        ? await readRelease(command[2], command[3])
        : null;
    const lock = await waitForRunLock(pool);

    try {
      const client = await pool.connect();

      try {
        if (command[0] === "export") {
          log.info("names exported", await exportNames(client, command[1]));
          return;
        }

        const counts = await rebuildSearch(client, () =>
          release
            ? publishNames(client, command[1], release)
            : unpublishNames(client, command[1]),
        );

        log.info(`names ${command[0]}ed`, {
          id: command[1],
          ...counts,
          ...(release && {
            loaded: release.names.length,
            shown: await shownNames(client, command[1]),
          }),
        });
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
  log.error("name release failed", { error: String(error) });
  process.exitCode = 1;
}
