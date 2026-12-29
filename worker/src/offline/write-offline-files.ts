import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";

import type pg from "pg";

import { withClient } from "../db/with-client.js";
import { ensureStateMatches } from "../import/rebuild-state.js";
import { appliedVersion, openState } from "../import/state.js";
import { latestImportedVersion } from "../ledger.js";
import { log } from "../log.js";

import { productNumbering, readCatalogue } from "./catalogue.js";
import { isOfflineDue } from "./due.js";
import {
  publishManifest,
  readKeptManifests,
  readManifest,
  refuseWhenFull,
  removeOldFiles,
} from "./file-store.js";
import { encodePrices, PRICES_FORM } from "./format/encode-prices.js";
import type { FileEntry, IManifest } from "./manifest.js";
import { saveNames } from "./names-store.js";
import { readSquares } from "./read-prices.js";
import { saveWithChanges } from "./save-with-changes.js";

export interface IOfflineInput {
  pool: pg.Pool;
  workDir: string;
  /** The volume the gateway serves under /v1/offline/ */
  offlineDir: string;
  now: Date;
}

async function savePrices(
  input: IOfflineInput,
  catalogue: Awaited<ReturnType<typeof readCatalogue>>,
  version: string,
  older: IManifest[],
  tmpDir: string,
) {
  const files = new Map<string, FileEntry>();
  const soldIn = new Map<string, Int32Array>();
  const state = await openState(input.workDir);

  try {
    // Publication already holds the import lock, even on a day without a new archive.
    await withClient(input.pool, (client) =>
      ensureStateMatches(client, state.duck, tmpDir),
    );
    const applied = await appliedVersion(state.duck);

    if (applied !== version) {
      throw new Error(`the disk copy holds ${applied}, not ${version}`);
    }

    for await (const { square, chains } of readSquares(
      input.pool,
      state.duck,
      catalogue,
      tmpDir,
    )) {
      files.set(
        square,
        await saveWithChanges(
          input.offlineDir,
          encodePrices(chains),
          older.map(({ squares }) => squares[square]?.prices[0]),
        ),
      );
      soldIn.set(
        square,
        Int32Array.from(new Set(chains.flatMap(({ ids }) => ids))),
      );
    }
  } finally {
    state.close();
  }

  return { files, soldIn };
}

/** Whether a new set is due, which needs no lock to find out. */
export async function isWriteDue({
  pool,
  offlineDir,
  now,
}: Pick<IOfflineInput, "pool" | "offlineDir" | "now">): Promise<boolean> {
  return (await findDue(pool, offlineDir, now)) !== null;
}

async function findDue(pool: pg.Pool, offlineDir: string, now: Date) {
  const version = await latestImportedVersion(pool);
  if (!version) return null;

  const written = await readManifest(offlineDir);
  const ids = await productNumbering(pool);
  // Files of another numbering or form share nothing with these.
  const last =
    written?.ids === ids && written.form === PRICES_FORM ? written : null;

  return isOfflineDue(now, version, last) ? { version, ids } : null;
}

/** Writes the day's files for phones without signal, once a day. True when it wrote them. */
export async function writeOfflineFiles(
  input: IOfflineInput,
): Promise<boolean> {
  const { pool, offlineDir, now } = input;
  const due = await findDue(pool, offlineDir, now);
  if (!due) return false;

  const { version, ids } = due;

  // First, so a full volume can free itself.
  await removeOldFiles(offlineDir, now);
  await refuseWhenFull(offlineDir);
  await mkdir(input.workDir, { recursive: true });

  // Files of another numbering or form share nothing with these.
  const older = (await readKeptManifests(offlineDir)).filter(
    (manifest) => manifest.ids === ids && manifest.form === PRICES_FORM,
  );
  const tmpDir = await mkdtemp(join(input.workDir, "offline-"));

  try {
    const catalogue = await readCatalogue(pool, ids);
    const { files, soldIn } = await savePrices(
      input,
      catalogue,
      version,
      older,
      tmpDir,
    );
    const names = await saveNames(pool, offlineDir, soldIn, older);
    const manifest: IManifest = {
      form: PRICES_FORM,
      ids,
      version,
      writtenAt: now.toISOString(),
      names: names.shared,
      squares: Object.fromEntries(
        [...files].map(([square, prices]) => [
          square,
          { prices, names: names.squares.get(square) ?? null },
        ]),
      ),
    };

    // Again with the day's files in; the next run removes them, as no manifest names them.
    await refuseWhenFull(offlineDir);
    await publishManifest(offlineDir, manifest);
    await removeOldFiles(offlineDir, now);

    log.info("offline files written", { version, squares: files.size });

    return true;
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}
