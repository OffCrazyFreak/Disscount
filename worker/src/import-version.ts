import { rm } from "node:fs/promises";
import { join } from "node:path";

import type pg from "pg";

import { downloadArchive } from "./archive/download.js";
import { extractArchive, listChains } from "./archive/extract.js";
import { inspectChains } from "./archive/inspect.js";
import type { ArchiveVersion } from "./archive/list.js";
import { importDay } from "./import/import-day.js";
import type { ILedgerEntry } from "./ledger.js";
import { log } from "./log.js";
import type { IUploadFile } from "./storage/upload-budget.js";
import type { IObjectStore } from "./storage/r2.js";
import { createImportDir } from "./work-dir.js";

export interface IImportDependencies {
  store: IObjectStore;
  checkUpload?: (files: IUploadFile[]) => Promise<void>;
  pool: pg.Pool;
  workDir: string;
  now: () => Date;
  fetchArchiveList: () => Promise<ArchiveVersion[]>;
  downloadArchive?: typeof downloadArchive;
  /** Looks for new chains and changed files; left out where nobody is told. */
  notePriceFileChanges?: (csvDir: string, chains: string[]) => Promise<void>;
  historyOnly?: boolean;
}

// The download URL names a day, not a version, so a republish of the same size would pass the size check.
async function assertStillPublished(
  version: ArchiveVersion,
  deps: IImportDependencies,
) {
  const current = (await deps.fetchArchiveList()).find(
    (archive) => archive.date === version.date,
  );

  if (current?.updated !== version.updated) {
    throw new Error(
      `the ${version.date} archive was republished during the download; the next run imports the new version`,
    );
  }
}

export async function importVersion(
  version: ArchiveVersion,
  deps: IImportDependencies,
): Promise<ILedgerEntry> {
  const dir = await createImportDir(deps.workDir, version.date);

  try {
    const download = deps.downloadArchive ?? downloadArchive;
    const archive = await download(version, join(dir, "archive.zip"));

    await assertStillPublished(version, deps);

    const csvDir = join(dir, "csv");

    await extractArchive(archive.path, csvDir);
    await rm(archive.path);

    const chains = await listChains(csvDir);

    // Before the import, which a changed file can fail.
    await deps
      .notePriceFileChanges?.(csvDir, chains)
      .catch((error: unknown) =>
        log.warn("price file check failed", { error: String(error) }),
      );

    const entry: ILedgerEntry = {
      date: version.date,
      updated: version.updated,
      size: version.size,
      etag: archive.etag,
      importedAt: deps.now().toISOString(),
      chains: await inspectChains(csvDir, chains, join(dir, "duckdb")),
    };

    await importDay({ ...deps, csvDir, tmpDir: dir, entry });

    return entry;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
