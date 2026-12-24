import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";

import type pg from "pg";

import { appliedVersion, openState } from "../import/state.js";
import { latestImportedVersion } from "../ledger.js";
import { log } from "../log.js";

import { productNumbering, readCatalogue } from "./catalogue.js";
import { isOfflineDue } from "./due.js";
import {
  publishManifest,
  readManifest,
  refuseWhenFull,
  removeOldFiles,
  saveFile,
} from "./file-store.js";
import { encodePrices, PRICES_FORM } from "./format/encode-prices.js";
import type { FileEntry, IManifest } from "./manifest.js";
import { saveAllNames } from "./names-store.js";
import { readSquares } from "./read-prices.js";

export interface IOfflineInput {
  pool: pg.Pool;
  workDir: string;
  /** The volume the gateway serves under /v1/offline/ */
  offlineDir: string;
  now: Date;
}

function soldIds(chains: { products: { id: number }[] }[]): Int32Array {
  const ids = new Set(
    chains.flatMap(({ products }) => products.map(({ id }) => id)),
  );

  return Int32Array.from(ids);
}

async function savePrices(
  input: IOfflineInput,
  catalogue: Awaited<ReturnType<typeof readCatalogue>>,
  version: string,
  tmpDir: string,
) {
  const files = new Map<string, FileEntry>();
  const soldIn = new Map<string, Int32Array>();
  const state = await openState(input.workDir);

  try {
    // After a crash the copy may be behind Postgres until the next import; its prices would carry the wrong day.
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
      files.set(square, await saveFile(input.offlineDir, encodePrices(chains)));
      soldIn.set(square, soldIds(chains));
    }
  } finally {
    state.close();
  }

  return { files, soldIn };
}

/** Writes the day's files for phones without signal, once a day. True when it wrote them. */
export async function writeOfflineFiles(
  input: IOfflineInput,
): Promise<boolean> {
  const { pool, offlineDir, now } = input;
  const version = await latestImportedVersion(pool);
  if (!version) return false;

  const last = await readManifest(offlineDir);
  const ids = await productNumbering(pool);
  if (!isOfflineDue(now, version, last, ids)) return false;

  await refuseWhenFull(offlineDir);
  await mkdir(input.workDir, { recursive: true });

  const tmpDir = await mkdtemp(join(input.workDir, "offline-"));

  try {
    const catalogue = await readCatalogue(pool, ids);
    const { files, soldIn } = await savePrices(
      input,
      catalogue,
      version,
      tmpDir,
    );
    const names = await saveAllNames(
      pool,
      offlineDir,
      soldIn,
      last?.ids === ids ? last : null,
      now,
    );
    const manifest: IManifest = {
      form: PRICES_FORM,
      ids,
      version,
      writtenAt: now.toISOString(),
      names: names.names,
      squares: Object.fromEntries(
        [...files].map(([square, prices]) => [
          square,
          { prices, names: names.squares.get(square) ?? null },
        ]),
      ),
    };

    await publishManifest(offlineDir, manifest);
    await removeOldFiles(offlineDir, now);

    log.info("offline files written", { version, squares: files.size });

    return true;
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}
