import { rm } from "node:fs/promises";
import { join } from "node:path";

import { downloadArchive } from "./archive/download.js";
import { extractArchive, listChains } from "./archive/extract.js";
import { inspectChains } from "./archive/inspect.js";
import type { ArchiveVersion } from "./archive/list.js";
import type { ILedgerEntry } from "./ledger.js";
import { createImportDir } from "./work-dir.js";

export interface IImportDependencies {
  workDir: string;
  now: () => Date;
  fetchArchiveList: () => Promise<ArchiveVersion[]>;
  downloadArchive?: typeof downloadArchive;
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

    const chains = await inspectChains(
      csvDir,
      await listChains(csvDir),
      join(dir, "duckdb"),
    );

    return {
      date: version.date,
      updated: version.updated,
      size: version.size,
      etag: archive.etag,
      importedAt: deps.now().toISOString(),
      chains,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
