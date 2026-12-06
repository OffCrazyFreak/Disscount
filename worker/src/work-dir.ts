import { mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";

import { log } from "./log.js";

// A version takes minutes, so a folder this old belongs to a run that crashed, never to one still going.
const ABANDONED_AFTER_MS = 6 * 60 * 60 * 1000;

// Its own folder per import, so a manual run next to the scheduled one never deletes the other's files.
export async function createImportDir(workDir: string, date: string) {
  await mkdir(workDir, { recursive: true });

  const dir = await mkdtemp(join(workDir, `${date}-`));

  await mkdir(join(dir, "duckdb"));

  return dir;
}

// Another run may have finished and removed its folder since readdir; any other error still stops the run.
function skipIfGone(error: NodeJS.ErrnoException): null {
  if (error.code === "ENOENT") {
    return null;
  }

  throw error;
}

export async function removeAbandonedDirs(workDir: string, now: Date) {
  const entries = await readdir(workDir, { withFileTypes: true }).catch(
    () => [],
  );

  for (const entry of entries) {
    const path = join(workDir, entry.name);
    const modified = await stat(path).then((info) => info.mtimeMs, skipIfGone);

    if (modified !== null && now.getTime() - modified > ABANDONED_AFTER_MS) {
      log.warn("removing an abandoned import folder", { folder: entry.name });
      await rm(path, { recursive: true, force: true });
    }
  }
}
