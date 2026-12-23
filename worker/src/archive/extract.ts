import { execFile } from "node:child_process";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

// A day unpacks to about 2 GB (2026-12-23); more than this could fill the disk both sites share.
const MAX_UNPACKED_BYTES = 6_000_000_000;

// A day has 3 files per chain, about 120. Millions of empty ones would use up the disk's file table, not its bytes.
const MAX_ENTRIES = 10_000;

/** Bytes and entries written so far; past the entry limit the sizes no longer matter, so they are not read. */
async function writtenIn(dir: string) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  if (entries.length > MAX_ENTRIES)
    return { entries: entries.length, bytes: 0 };

  const sizes = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map(
        async (entry) => (await stat(join(entry.parentPath, entry.name))).size,
      ),
  );

  return {
    entries: entries.length,
    bytes: sizes.reduce((total, size) => total + size, 0),
  };
}

/** Counts what unzip writes while it runs, because an archive can list false sizes and unzip writes past them. */
export async function extractArchive(
  zipPath: string,
  targetDir: string,
  { maxBytes = MAX_UNPACKED_BYTES, checkEveryMs = 500 } = {},
) {
  const tooLarge = new Error(
    `the archive unpacks to over ${maxBytes} bytes or ${MAX_ENTRIES} files`,
  );
  let stopped = false;
  let checking = false;

  // Info-ZIP streams each entry to disk, so 1.7 GB of CSV never sits in memory.
  const unzip = run("unzip", ["-q", "-o", zipPath, "-d", targetDir], {
    maxBuffer: 1024 * 1024,
  });

  async function isPastLimit() {
    const { entries, bytes } = await writtenIn(targetDir);

    return bytes > maxBytes || entries > MAX_ENTRIES;
  }

  async function stopPastLimit() {
    // A slow disk must not pile up checks.
    if (checking) return;
    checking = true;

    // The folder appears with the first entry.
    const past = await isPastLimit().catch(() => false);
    checking = false;

    // Killed rather than aborted: an abort rejects at once, while unzip may still write into the folder.
    if (past) stopped = unzip.child.kill("SIGKILL") || stopped;
  }

  const watch = setInterval(() => void stopPastLimit(), checkEveryMs);

  try {
    await unzip;
  } catch (error) {
    throw stopped ? tooLarge : error;
  } finally {
    clearInterval(watch);
  }

  // A small archive can finish between two checks.
  if (await isPastLimit()) throw tooLarge;
}

// A chain is a top-level folder; archive-info.txt and anything else at the top is ignored.
export async function listChains(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });

  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}
