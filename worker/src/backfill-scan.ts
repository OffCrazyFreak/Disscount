import { appendFile, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

import { DuckDBInstance } from "@duckdb/node-api";

import { downloadArchive } from "./archive/download.js";
import { extractArchive, listChains } from "./archive/extract.js";
import { fetchArchiveList } from "./archive/list.js";
import { scanChain } from "./backfill/scan.js";
import { log } from "./log.js";
import { createImportDir } from "./work-dir.js";

// Reads every archive day in a range for rows that would fail, hide or skew a day, one JSON line per finding, so a
// backfill is started or resumed knowing them: docs/PRICE-WORKER.md, "History from before the first import".
async function main() {
  const [out, from = "", to = "9999-12-31"] = process.argv.slice(2);

  if (!out) {
    throw new Error(
      "usage: node dist/backfill-scan.js <output folder> [from date] [to date]",
    );
  }

  const workDir = join(out, "work");
  const findingsPath = join(out, "findings.jsonl");
  const archives = (await fetchArchiveList())
    .filter((day) => day.date >= from && day.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date));

  await mkdir(out, { recursive: true });

  for (const version of archives) {
    const started = Date.now();
    const dir = await createImportDir(workDir, version.date);

    try {
      const archive = await downloadArchive(version, join(dir, "archive.zip"));
      const csvDir = join(dir, "csv");

      await extractArchive(archive.path, csvDir);
      await rm(archive.path);

      const instance = await DuckDBInstance.create(":memory:", {
        memory_limit: "512MB",
        threads: "2",
        temp_directory: join(dir, "duckdb"),
      });
      const connection = await instance.connect();
      let found = 0;

      try {
        for (const chain of await listChains(csvDir)) {
          for (const finding of await scanChain(connection, csvDir, chain)) {
            await appendFile(
              findingsPath,
              JSON.stringify({ date: version.date, ...finding }) + "\n",
            );
            found += 1;
          }
        }
      } finally {
        connection.closeSync();
        instance.closeSync();
      }

      log.info("scanned", {
        date: version.date,
        findings: found,
        seconds: Math.round((Date.now() - started) / 1000),
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

try {
  await main();
} catch (error) {
  log.error("scan failed", { error: String(error) });
  process.exitCode = 1;
}
