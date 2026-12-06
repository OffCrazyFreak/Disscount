import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { promisify } from "node:util";

const run = promisify(execFile);

// Info-ZIP's unzip streams each entry to disk, so a 300 MB archive with 1.7 GB of CSV never sits in memory.
// -o overwrites leftovers of an interrupted run; the entries are plain chain folders with three CSV files.
export async function extractArchive(zipPath: string, targetDir: string) {
  await run("unzip", ["-q", "-o", zipPath, "-d", targetDir], {
    maxBuffer: 1024 * 1024,
  });
}

// A chain is a top-level folder; archive-info.txt and anything else at the top is ignored.
export async function listChains(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}
