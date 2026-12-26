import { existsSync, readFileSync } from "node:fs";
import { appendFile, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { DuckDBInstance } from "@duckdb/node-api";

import { downloadArchive } from "./archive/download.js";
import { extractArchive, listChains } from "./archive/extract.js";
import { fetchArchiveList, type ArchiveVersion } from "./archive/list.js";
import { scanChain, type IScanFinding } from "./backfill/scan.js";
import { log } from "./log.js";
import { createImportDir } from "./work-dir.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function scanDay(
  version: ArchiveVersion,
  workDir: string,
): Promise<IScanFinding[]> {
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

    try {
      const connection = await instance.connect();
      const findings: IScanFinding[] = [];

      try {
        for (const chain of await listChains(csvDir)) {
          findings.push(...(await scanChain(connection, csvDir, chain)));
        }
      } finally {
        connection.closeSync();
      }

      return findings;
    } finally {
      instance.closeSync();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function versionKey(version: ArchiveVersion) {
  return `${version.date} ${version.updated}`;
}

function readLines(path: string) {
  return existsSync(path)
    ? readFileSync(path, "utf8").split("\n").filter(Boolean)
    : [];
}

// Each finished version is listed in done.txt, so a stopped scan resumes and a republished day is scanned again.
// Findings a stopped run wrote for a version it did not finish are dropped before the scan goes on.
async function finishedVersions(findingsPath: string, donePath: string) {
  const done = new Set(readLines(donePath));
  const kept = readLines(findingsPath).filter((line) => {
    const finding = JSON.parse(line) as { date: string; updated: string };

    return done.has(`${finding.date} ${finding.updated}`);
  });

  await writeFile(findingsPath, kept.map((line) => line + "\n").join(""));

  return done;
}

// Reads every archive day in a range for rows that would fail, hide or skew a day, one JSON line per finding, so a
// backfill is started or resumed knowing them: docs/PRICE-WORKER.md, "History from before the first import".
async function main() {
  const [out, from = "0000-01-01", to = "9999-12-31"] = process.argv.slice(2);

  if (!out || !DATE.test(from) || !DATE.test(to)) {
    throw new Error(
      "usage: node dist/backfill-scan.js <output folder> [from YYYY-MM-DD] [to YYYY-MM-DD]",
    );
  }

  await mkdir(out, { recursive: true });

  const findingsPath = join(out, "findings.jsonl");
  const donePath = join(out, "done.txt");
  const done = await finishedVersions(findingsPath, donePath);
  const archives = (await fetchArchiveList())
    .filter(
      (day) => day.date >= from && day.date <= to && !done.has(versionKey(day)),
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  for (const version of archives) {
    const started = Date.now();
    let findings: IScanFinding[];

    // A day that cannot be downloaded or unpacked is itself a finding; the scan goes on to the next day.
    try {
      findings = await scanDay(version, join(out, "work"));
    } catch (error) {
      findings = [
        {
          chain: "",
          file: "archive",
          kind: "unreadable_archive",
          rows: 0,
          examples: [String(error)],
        },
      ];
    }

    const lines = findings.map(
      (finding) =>
        JSON.stringify({
          date: version.date,
          updated: version.updated,
          ...finding,
        }) + "\n",
    );

    await appendFile(findingsPath, lines.join(""));
    await appendFile(donePath, versionKey(version) + "\n");
    log.info("scanned", {
      date: version.date,
      findings: findings.length,
      seconds: Math.round((Date.now() - started) / 1000),
    });
  }
}

try {
  await main();
} catch (error) {
  log.error("scan failed", { error: String(error) });
  process.exitCode = 1;
}
