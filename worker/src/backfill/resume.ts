import { createHash } from "node:crypto";
import { constants, createReadStream } from "node:fs";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";

import type pg from "pg";

import { importedDates } from "../ledger.js";
import { log } from "../log.js";
import type { IBackupStore } from "../storage/r2.js";

import { EXPORTS } from "./export.js";
import { loadBackfill } from "./load.js";
import { dayFiles, uploadBackfill } from "./upload.js";

async function fileDigest(path: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

export async function uploadPlan(
  client: pg.PoolClient,
  dir: string,
  destination: [string, string],
) {
  const [before] = await importedDates(client);
  if (!before) throw new Error("let the import write a day first");
  const history = join(dir, "history");
  const files = await dayFiles(join(dir, "r2"), before);

  files.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const hash = createHash("sha256").update(
    JSON.stringify([destination, before]),
  );
  for (const { file } of Object.values(EXPORTS))
    hash.update(await fileDigest(join(history, file)));
  for (const { key, path } of files)
    hash.update(JSON.stringify([key, await fileDigest(path)]));
  return { files, history, fingerprint: hash.digest("hex") };
}

// The database commit and its upload plan must survive a crash together.
export async function resumeBackfill(
  client: pg.PoolClient,
  dir: string,
  store: IBackupStore,
  destination: [string, string],
) {
  // The run lock excludes another loader. Only reclaim private copies marked by this job.
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (
      !entry.isDirectory() ||
      !/^\.history-load-[a-zA-Z0-9]{6}$/.test(entry.name)
    )
      continue;
    const path = join(dir, entry.name);
    if ((await readdir(path)).includes(".pingai-history-copy"))
      await rm(path, { recursive: true, force: true });
  }
  const staging = await mkdtemp(join(dir, ".history-load-"));
  try {
    await writeFile(join(staging, ".pingai-history-copy"), "");
    await stageInputs(client, dir, staging);
    return await loadStaged(client, staging, store, destination);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

// A private copy keeps the fingerprint tied to the bytes consumed by SQL and object storage.
async function stageInputs(
  client: pg.PoolClient,
  dir: string,
  staging: string,
) {
  const [before] = await importedDates(client);
  if (!before) throw new Error("let the import write a day first");
  await mkdir(join(staging, "history"));
  for (const { file } of Object.values(EXPORTS)) {
    await copyFile(
      join(dir, "history", file),
      join(staging, "history", file),
      constants.COPYFILE_FICLONE,
    );
  }
  for (const { key, path } of await dayFiles(join(dir, "r2"), before)) {
    const target = join(staging, "r2", key);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(path, target, constants.COPYFILE_FICLONE);
  }
}

async function loadStaged(
  client: pg.PoolClient,
  dir: string,
  store: IBackupStore,
  destination: [string, string],
) {
  const { files, history, fingerprint } = await uploadPlan(
    client,
    dir,
    destination,
  );

  const {
    rows: [plan],
  } = await client.query<{
    fingerprint: string;
    uploaded: string[];
    complete: boolean;
  }>(
    "SELECT fingerprint, uploaded, completed_at IS NOT NULL AS complete FROM prices.history_upload",
  );
  if (plan?.complete) throw new Error("history already loaded and uploaded");
  if (plan && plan.fingerprint !== fingerprint)
    throw new Error("restore the original history folder and bucket to resume");
  if (!plan)
    log.info(
      "history loaded",
      await loadBackfill(client, history, fingerprint),
    );

  const result = await uploadBackfill(
    store,
    files,
    new Set(plan?.uploaded),
    async (key) => {
      await client.query(
        "UPDATE prices.history_upload SET uploaded = array_append(array_remove(uploaded, $1::text), $1::text) WHERE singleton",
        [key],
      );
    },
  );
  await client.query(
    "UPDATE prices.history_upload SET completed_at = now() WHERE singleton",
  );
  return result;
}
