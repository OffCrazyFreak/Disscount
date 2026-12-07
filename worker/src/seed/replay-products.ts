import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";

import type { ArchiveVersion } from "../archive/list.js";
import { listRemoteZip, readRemoteZipEntry } from "../archive/remote-zip.js";
import { quote, readCsv } from "../import/sql.js";
import { log } from "../log.js";

const PARALLEL_FILES = 4;

export interface IReplayDependencies {
  listEntries: typeof listRemoteZip;
  readEntry: typeof readRemoteZipEntry;
}

const remote: IReplayDependencies = {
  listEntries: listRemoteZip,
  readEntry: readRemoteZipEntry,
};

export async function openReplay(dir: string) {
  await mkdir(join(dir, "files"), { recursive: true });

  const instance = await DuckDBInstance.create(join(dir, "replay.duckdb"), {
    memory_limit: "384MB",
    threads: "2",
  });
  const duck = await instance.connect();

  // The first row each chain product code had, as cijene.dev's import keeps it (senko/cijene-api service/db/import.py).
  await duck.run(`CREATE TABLE IF NOT EXISTS first_seen (
      chain VARCHAR, code VARCHAR, barcode VARCHAR, name VARCHAR, brand VARCHAR, category VARCHAR,
      unit VARCHAR, quantity VARCHAR, first_seen DATE, PRIMARY KEY (chain, code))`);
  await duck.run("CREATE TABLE IF NOT EXISTS replayed (date DATE PRIMARY KEY)");

  return {
    duck,
    close() {
      try {
        duck.closeSync();
      } finally {
        instance.closeSync();
      }
    },
  };
}

async function keepNewCodes(
  duck: DuckDBConnection,
  path: string,
  chain: string,
  date: string,
) {
  await duck.run(`INSERT INTO first_seen
      SELECT ${quote(chain)}, product_id, barcode, name, brand, category, unit, quantity, DATE ${quote(date)}
      FROM ${readCsv(path)}
      WHERE product_id IS NOT NULL
        -- A row whose key would pass 50 characters is skipped, as upstream skips it, so a later valid row links the code.
        AND CASE WHEN barcode LIKE '%:%' OR regexp_full_match(trim(barcode), '[0-9]{8,}') THEN length(trim(barcode)) <= 50
                 ELSE length(${quote(chain)}) + 1 + length(trim(product_id)) <= 50 END
        AND NOT EXISTS (SELECT 1 FROM first_seen f WHERE f.chain = ${quote(chain)} AND f.code = product_id)
      -- Upstream writes one row per product id (crawler/store/output.py); this only keeps the key unique.
      QUALIFY row_number() OVER (PARTITION BY product_id) = 1`);
}

async function replayArchive(
  duck: DuckDBConnection,
  dir: string,
  archive: ArchiveVersion,
  deps: IReplayDependencies,
) {
  const entries = (await deps.listEntries(archive.url, archive.size))
    .filter((entry) => /^[^/]+\/products\.csv$/.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  for (let start = 0; start < entries.length; start += PARALLEL_FILES) {
    const batch = entries.slice(start, start + PARALLEL_FILES);
    const files = await Promise.all(
      batch.map((entry) => deps.readEntry(archive.url, entry)),
    );

    for (const [index, entry] of batch.entries()) {
      const chain = entry.name.slice(0, entry.name.indexOf("/"));
      const path = join(dir, "files", `${chain}.csv`);

      await writeFile(path, files[index]!);
      await keepNewCodes(duck, path, chain, archive.date);
      await rm(path);
    }
  }

  await duck.run(`INSERT INTO replayed VALUES (DATE ${quote(archive.date)})`);
}

// Oldest day first, each in one transaction, so a stopped replay resumes at the first day it has not finished.
export async function replayProducts(
  duck: DuckDBConnection,
  dir: string,
  archives: ArchiveVersion[],
  deps: IReplayDependencies = remote,
) {
  const done = new Set(
    (
      await duck.runAndReadAll(
        "SELECT strftime(date, '%Y-%m-%d') FROM replayed",
      )
    )
      .getRows()
      .map(([date]) => String(date)),
  );
  const pending = archives
    .filter((archive) => !done.has(archive.date))
    .sort((a, b) => a.date.localeCompare(b.date));

  for (const archive of pending) {
    await duck.run("BEGIN");

    try {
      await replayArchive(duck, dir, archive, deps);
      await duck.run("COMMIT");
    } catch (error) {
      await duck.run("ROLLBACK");
      throw error;
    }

    log.info("archive products replayed", { date: archive.date });
  }
}
